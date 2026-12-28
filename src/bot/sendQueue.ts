import { GrammyError, InlineKeyboard, InputFile, Keyboard } from 'grammy';
import type { Api } from 'grammy';
import type { InlineKeyboardMarkup, ReplyKeyboardMarkup } from 'grammy/types';
import { qrPng } from './qr.ts';
import { resendTargets } from '../engine/resend.ts';
import type { Game } from '../engine/round.ts';
import type { Entry } from '../store/namelist.ts';
import type { Photos } from '../store/photos.ts';

export const showMyCodeButton = new InlineKeyboard().text('Show my code', 'code');
// The permanent button below the text box: a tap posts the label, which the bot hears as /code. It goes on every message
// without an inline keyboard, as a message carries one reply_markup; Telegram keeps it once shown.
export const showMyCodeLabel = '💀 Show my code';
export const showMyCodeKeyboard = new Keyboard().text(showMyCodeLabel).persistent().resized();

// One message to one player in a Round. chatId: null for a Portal player, whose messages never enter this queue.
// targetRotation: the Rotation of the Target it carries, if it carries one.
// qr: text to send as a QR code photo, with text as its caption. showMyCode: add the [Show my code] button (else the keyboard).
// textIfHeld: sent, without the Target, instead of a held Target message (a Rotation message keeps its Zone lines).
// photoEntryId: the Namelist entry whose registration photo it carries, if it has one (the Target's).
export type Outbound = {
  playerId: string;
  roundId: string;
  chatId: number | null;
  text: string;
  targetRotation?: number;
  qr?: string;
  showMyCode?: boolean;
  textIfHeld?: string;
  photoEntryId?: string;
};
// What this queue takes: a message with a chat.
export type TelegramMessage = Outbound & { chatId: number };

// Default, not in the spec (Open questions, bot 20): about 25 messages a second overall, so 50 go out in about 2 seconds.
const GAP_MS = 1000 / 25;

// Default, not in the spec (Open questions, bot 20): a failure other than a 4xx is retried 3 times, 1, 2 and 4 s later.
// Target messages are not retried themselves: see RESEND_AFTER_MS.
const RETRIES = 3;

// A failed Target message arms one re-send this much later, which sends every failed player their current Target, so an
// outage retries spaced out, never tight, and a stale Target never follows a newer one.
const RESEND_AFTER_MS = 10_000;

// A hung Telegram call fails after this, into the retry path, instead of holding the queue for grammY's 500 s.
export const SEND_TIMEOUT_MS = 10_000;

// A slow photo read sends the text instead, so it never eats the send's budget or holds the queue.
const PHOTO_READ_TIMEOUT_MS = 3_000;

// A slow targetsHeld read sends the message, as a failed one does.
const HELD_READ_TIMEOUT_MS = 3_000;

// What a log may hold of an error. The object itself carries the payload (a Target's name) and the URL (the bot token);
// grammY's messages carry neither: "Call to 'sendMessage' failed! (400: Bad Request: chat not found)".
export const reason = (err: unknown) => (err instanceof Error ? err.message : String(err));

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Telegram's caption limit: a longer text goes as text, without the photo.
const MAX_CAPTION = 1024;

// grammY types the signal as its abort-controller shim; it accepts a native one at runtime.
export type Signal = Parameters<Api['sendMessage']>[3];

// entry: the Namelist entry from the live cache, read at send time so a retake or a name edit since queueing is used.
// ready: the cache's load; a send waits for it, so a Target sent at boot (driver pass, re-send) still carries its photo.
export type PhotoPath = Pick<Photos, 'get' | 'setFileId' | 'clearFileId'> & { entry(entryId: string): Entry | undefined; ready?: Promise<unknown> };

// Sends text, as the caption of the entry's registration photo (protected) when it has one, else as a text message.
// Shared by the send queue and the bot's replies, so a photo is uploaded once: its file_id is stored on the entry and
// remembered here until the cache brings it back. A photo Telegram refuses with 400 is sent at once as text; any other
// failure is thrown, for the caller's rules.
export function photoSender(photos?: PhotoPath) {
  const uploaded = new Map<string, string>(); // entryId/photoAt -> file_id
  return async (api: Api, chatId: number, text: string, entryId?: string, other: { reply_markup?: InlineKeyboardMarkup | ReplyKeyboardMarkup } = {}, signal?: Signal) => {
    if (entryId) await photos?.ready;
    const entry = entryId && text.length <= MAX_CAPTION ? photos?.entry(entryId) : undefined;
    if (photos && entryId && entry?.photoAt) {
      const key = `${entryId}/${entry.photoAt}`;
      const fileId = entry.photoFileId ?? uploaded.get(key);
      const options = { caption: text, protect_content: true, ...other };
      try {
        if (fileId) return await api.sendPhoto(chatId, fileId, options, signal);
        const timedOut = sleep(PHOTO_READ_TIMEOUT_MS).then(() => Promise.reject(new Error('timed out')));
        const photo = await Promise.race([photos.get(entryId), timedOut]).catch((err) => void console.error(`Reading photo ${entryId} failed:`, err));
        if (photo) {
          const sent = await api.sendPhoto(chatId, new InputFile(photo.jpeg, 'photo.jpg'), options, signal);
          const id = sent.photo.at(-1)!.file_id; // the largest size
          uploaded.set(`${entryId}/${photo.takenAt}`, id);
          photos.setFileId(entryId, photo.takenAt, id).catch((e) => console.error(`Storing the file_id of ${entryId} failed:`, e));
          return sent;
        }
      } catch (err) {
        if (!(err instanceof GrammyError && err.error_code === 400)) throw err;
        console.error(`Photo ${entryId} refused, sent as text:`, reason(err));
        if (fileId) {
          uploaded.delete(key);
          photos.clearFileId(entryId, fileId).catch((e) => console.error(`Clearing the file_id of ${entryId} failed:`, e));
        }
      }
    }
    return api.sendMessage(chatId, text, other, signal);
  };
}

type Item = { m: TelegramMessage; tries: number };

// The one in-process send queue. Sends start GAP_MS apart without waiting for the replies; a player's next message waits for
// the reply to their last, so each player's stay in order. recordTargetSent is called once a Target-carrying message is delivered.
// targetsHeld: read just before a Target-carrying message goes out; true drops it (a Pause, or a later Rotation applied).
// readGame: the Game for resend(), the re-send of Targets (spec, Delivery rules), run at boot, after each Rotation, and RESEND_AFTER_MS after a
// Target message fails.
// sendText: the photo send, shared with the bot.
export function createSendQueue(
  api: Api,
  recordTargetSent: (m: Outbound) => Promise<unknown>,
  targetsHeld = async (_m: Outbound) => false,
  readGame?: () => Promise<Game>,
  sendText = photoSender(),
) {
  const queue: Item[] = [];
  const pending = new Set<Item>(); // queued, being sent, or waiting to retry; a code taken out is superseded, and goes no further
  const busy = new Set<string>(); // playerIds with a send in flight
  let heldUntil = 0; // the end of a 429's wait
  let nextSlot = 0; // when the next send may start
  const done = new Map<string, number>(); // roundId/playerId -> last Rotation whose Target this process delivered or got a 4xx for
  const failed = new Map<string, number>(); // roundId/playerId whose last Target message failed (owed, whatever the Game read says) -> which failure
  const fresh = (m: TelegramMessage): Item => ({ m, tries: 0 });
  let draining = false;
  let resends = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let fails = 0;
  const arm = () => (timer ??= setTimeout(() => ((timer = undefined), void resend()), RESEND_AFTER_MS));

  function push(items: Item[]) {
    for (const item of items) pending.add(item);
    queue.push(...items);
    start();
  }

  function start() {
    if (!draining) void drain();
  }

  // One re-send at a time, so two never pick the same player.
  function resend() {
    if (!readGame) return resends;
    return (resends = resends
      .then(async () => {
        const seen = new Map(failed);
        const game = await readGame();
        const roundId = game.config?.currentRoundId;
        const rotation = game.round?.currentRotation ?? 0;
        // A failed player is owed even if the Game says otherwise (an inherited Target failed after the Rotation's was recorded).
        const participants = Object.fromEntries(
          Object.entries(game.participants).map(([id, p]) => [id, failed.has(`${roundId}/${id}`) ? { ...p, targetSentRotation: -1 } : p]),
        );
        // done covers a delivery whose targetSentRotation write the Game read may have missed.
        // A failure during the read is newer than the Game read: left to the re-send that failure armed.
        const waiting = (id: string) =>
          failed.get(`${roundId}/${id}`) !== seen.get(`${roundId}/${id}`) ||
          (done.get(`${roundId}/${id}`) ?? -1) >= rotation ||
          [...pending].some(({ m }) => m.playerId === id && m.roundId === roundId && (m.targetRotation ?? -1) >= rotation);
        push(resendTargets({ ...game, participants }, waiting).map(fresh));
      })
      .catch((err) => {
        console.error('Target re-send failed:', err);
        if (failed.size) arm(); // a failed Game read must not strand the failed players until the next Rotation
      }));
  }

  // Back to the front, before the player's later messages, for the end of a 429's wait. Not a retry. A superseded code is dropped.
  function requeue(item: Item, m: TelegramMessage) {
    if (!pending.has(item)) return;
    const again = { m, tries: item.tries };
    pending.add(again);
    queue.unshift(again);
    start();
  }

  async function deliver(item: Item): Promise<void> {
    let { m, tries } = item;
    const key = `${m.roundId}/${m.playerId}`;
    // A failed read sends it anyway. A dropped one is superseded: the later Rotation, or the Resume, queues the current Target.
    if (m.targetRotation !== undefined && (await Promise.race([targetsHeld(m), sleep(HELD_READ_TIMEOUT_MS).then(() => false)]).catch(() => false))) {
      if (m.textIfHeld === undefined) return;
      m = { playerId: m.playerId, roundId: m.roundId, chatId: m.chatId, text: m.textIfHeld };
    }
    // The pace again, after the check: a stall in it would release every waiting message at once.
    const slot = Math.max(nextSlot, Date.now());
    nextSlot = slot + GAP_MS;
    if (slot > Date.now()) await sleep(slot - Date.now());
    if (heldUntil > Date.now()) return requeue(item, item.m); // whole, so it is checked again after the hold
    try {
      const signal = AbortSignal.timeout(SEND_TIMEOUT_MS) as Signal;
      if (m.qr) await api.sendPhoto(m.chatId, new InputFile(qrPng(m.qr), 'code.png'), { caption: m.text, protect_content: true, reply_markup: showMyCodeKeyboard }, signal);
      else await sendText(api, m.chatId, m.text, m.photoEntryId, { reply_markup: m.showMyCode ? showMyCodeButton : showMyCodeKeyboard }, signal);
    } catch (err) {
      const retryAfter = err instanceof GrammyError ? err.parameters.retry_after : undefined;
      if (retryAfter !== undefined) {
        heldUntil = Math.max(heldUntil, Date.now() + retryAfter * 1000); // a 429 holds the whole queue, since the limit is the bot's
        return requeue(item, m);
      }
      console.error(`Send to player ${m.playerId} failed:`, reason(err));
      // A 4xx (the player blocked the bot, chat not found) fails the same way every time; a 429 without retry_after is retried.
      const blocked = err instanceof GrammyError && err.error_code >= 400 && err.error_code < 500 && err.error_code !== 429;
      if (m.targetRotation !== undefined) {
        if (blocked) done.set(key, m.targetRotation); // not retried until the next Rotation
        else {
          done.delete(key); // an earlier delivery this Rotation (before an inherited Target) no longer counts
          failed.set(key, ++fails);
          arm();
        }
        if (blocked || m.textIfHeld === undefined) return;
        m = { playerId: m.playerId, roundId: m.roundId, chatId: m.chatId, text: m.textIfHeld }; // its Zone lines are retried alone, as text
      }
      if (!blocked && tries < RETRIES && pending.has(item)) {
        const next = { m, tries: tries + 1 };
        pending.add(next);
        setTimeout(() => (queue.push(next), start()), 1000 * 2 ** tries); // off the queue, so a failure never holds the rest
      }
      return;
    }
    if (m.targetRotation === undefined) return;
    done.set(key, m.targetRotation);
    failed.delete(key);
    void recordTargetSent(m).catch((err) => console.error('Recording targetSentRotation failed:', err));
  }

  async function drain() {
    draining = true;
    while (queue.length) {
      const held = heldUntil - Date.now();
      const next = queue.findIndex(({ m }) => !busy.has(m.playerId));
      if (held > 0 || next < 0) {
        await sleep(Math.max(held, GAP_MS));
        continue;
      }
      const [item] = queue.splice(next, 1);
      if (!pending.has(item)) continue; // a superseded code
      busy.add(item.m.playerId);
      void deliver(item).finally(() => (pending.delete(item), busy.delete(item.m.playerId)));
      await sleep(GAP_MS);
    }
    draining = false;
  }

  return {
    send(messages: TelegramMessage[]) {
      // A new code cancelled the player's earlier one, so an unsent one is no use.
      for (const { playerId } of messages.filter((m) => m.qr)) for (const old of pending) if (old.m.qr && old.m.playerId === playerId) pending.delete(old);
      push(messages.map(fresh));
    },
    resend,
  };
}
