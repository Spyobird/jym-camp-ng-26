import { GrammyError, InlineKeyboard, InputFile } from 'grammy';
import type { Api } from 'grammy';
import { qrPng } from './qr.ts';
import { resendTargets } from '../engine/resend.ts';
import type { Game } from '../engine/round.ts';

export const showMyCodeButton = new InlineKeyboard().text('Show my code', 'code');

// One message to one player in a Round. targetRotation: the Rotation of the Target it carries, if it carries one.
// qr: text to send as a QR code photo, with text as its caption. showMyCode: add the [Show my code] button.
// textIfHeld: sent, without the Target, instead of a held Target message (a Kill by scan keeps its Kill line).
export type Outbound = {
  playerId: string;
  roundId: string;
  chatId: number;
  text: string;
  targetRotation?: number;
  qr?: string;
  showMyCode?: boolean;
  textIfHeld?: string;
};

// Default, not in the spec (Open questions, bot 20): about 25 messages a second overall, so 50 go out in about 2 seconds.
const GAP_MS = 1000 / 25;

// Default, not in the spec (Open questions, bot 20): a failure other than a 4xx is retried 3 times, 1, 2 and 4 s later.
// Target messages are not retried themselves: see RESEND_AFTER_MS.
const RETRIES = 3;

// A failed Target message arms one re-send this much later, which sends every failed player their current Target, so an
// outage retries spaced out, never tight, and a stale Target never follows a newer one.
const RESEND_AFTER_MS = 10_000;

// A hung Telegram call fails after this, into the retry path, instead of holding the queue for grammY's 500 s.
const SEND_TIMEOUT_MS = 10_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Item = { m: Outbound; tries: number };

// The one in-process send queue. recordTargetSent is called once a Target-carrying message is delivered.
// targetsHeld: read just before a Target-carrying message goes out; true drops it (a Pause, or a later Rotation applied).
// readGame: the Game for resend(), the re-send of Targets (spec, Delivery rules), run at boot and RESEND_AFTER_MS after a
// Target message fails.
export function createSendQueue(
  api: Api,
  recordTargetSent: (m: Outbound) => Promise<unknown>,
  targetsHeld = async (_m: Outbound) => false,
  readGame?: () => Promise<Game>,
) {
  const queue: Item[] = [];
  const pending = new Set<Item>(); // queued, being sent, or waiting to retry
  const done = new Map<string, number>(); // roundId/playerId -> last Rotation whose Target this process delivered or got a 4xx for
  const failed = new Map<string, number>(); // roundId/playerId whose last Target message failed (owed, whatever the Game read says) -> which failure
  const fresh = (m: Outbound): Item => ({ m, tries: 0 });
  let draining = false;
  let resends = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let fails = 0;
  const arm = () => (timer ??= setTimeout(() => ((timer = undefined), void resend()), RESEND_AFTER_MS));

  function push(items: Item[]) {
    for (const item of items) pending.add(item);
    queue.push(...items);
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

  async function deliver({ m, tries }: Item): Promise<void> {
    const key = `${m.roundId}/${m.playerId}`;
    // A failed read sends it anyway. A dropped one is superseded: the later Rotation, or the Resume, queues the current Target.
    if (m.targetRotation !== undefined && (await targetsHeld(m).catch(() => false))) {
      if (m.textIfHeld === undefined) return;
      m = { playerId: m.playerId, roundId: m.roundId, chatId: m.chatId, text: m.textIfHeld };
    }
    try {
      // grammY types the signal as its abort-controller shim; it accepts a native one at runtime.
      const signal = AbortSignal.timeout(SEND_TIMEOUT_MS) as Parameters<Api['sendMessage']>[3];
      if (m.qr) await api.sendPhoto(m.chatId, new InputFile(qrPng(m.qr), 'code.png'), { caption: m.text, protect_content: true }, signal);
      else await api.sendMessage(m.chatId, m.text, m.showMyCode ? { reply_markup: showMyCodeButton } : undefined, signal);
    } catch (err) {
      const retryAfter = err instanceof GrammyError ? err.parameters.retry_after : undefined;
      if (retryAfter !== undefined) {
        await sleep(retryAfter * 1000); // a 429 holds the whole queue, since the limit is the bot's; it is not a retry
        return deliver({ m, tries });
      }
      console.error(`Send to player ${m.playerId} failed:`, err);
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
        m = { playerId: m.playerId, roundId: m.roundId, chatId: m.chatId, text: m.textIfHeld }; // its Kill line is retried alone
      }
      if (!blocked && tries < RETRIES) {
        const next = { m, tries: tries + 1 };
        pending.add(next);
        setTimeout(() => push([next]), 1000 * 2 ** tries); // off the queue, so a failure never holds the rest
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
      const item = queue.shift()!;
      await deliver(item);
      pending.delete(item);
      await sleep(GAP_MS);
    }
    draining = false;
  }

  return {
    send(messages: Outbound[]) {
      push(messages.map(fresh));
    },
    resend,
  };
}
