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
const RETRIES = 3;

// After the retries give up, the player's Target is re-sent this much later, so an outage retries spaced out, never tight.
const RESEND_AFTER_MS = 10_000;

// A hung Telegram call fails after this, into the retry path, instead of holding the queue for grammY's 500 s.
const SEND_TIMEOUT_MS = 10_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Item = { m: Outbound; tries: number; seq: number }; // seq: queue order of the first try, kept by its retries

// The one in-process send queue. recordTargetSent is called once a Target-carrying message is delivered.
// targetsHeld: read just before a Target-carrying message goes out; true drops it (a Pause, or a later Rotation applied).
// readGame: the Game for resend(), the re-send of Targets (spec, Delivery rules), run at boot and after a Target message
// fails or is dropped.
export function createSendQueue(
  api: Api,
  recordTargetSent: (m: Outbound) => Promise<unknown>,
  targetsHeld = async (_m: Outbound) => false,
  readGame?: () => Promise<Game>,
) {
  const queue: Item[] = [];
  const pending = new Set<Item>(); // queued, being sent, or waiting to retry
  const done = new Map<string, number>(); // roundId/playerId -> last Rotation whose Target this process delivered or got a 4xx for
  const delivered = new Map<string, number>(); // roundId/playerId -> seq of the last Target message this process delivered
  let queued = 0;
  const fresh = (m: Outbound): Item => ({ m, tries: 0, seq: queued++ });
  let draining = false;
  let resends = Promise.resolve();

  function push(items: Item[]) {
    for (const item of items) pending.add(item);
    queue.push(...items);
    if (!draining) void drain();
  }

  // One re-send at a time, so two never pick the same player. except: the player whose failed send triggered it.
  // owed: a player who gave up on this Rotation's Target, re-sent even if a racing delivery record says otherwise.
  function resend(except?: string, owed?: string) {
    if (!readGame) return resends;
    return (resends = resends
      .then(async () => {
        let game = await readGame();
        const p = owed && game.participants[owed];
        if (p) game = { ...game, participants: { ...game.participants, [owed!]: { ...p, targetSentRotation: -1 } } };
        const roundId = game.config?.currentRoundId;
        const rotation = game.round?.currentRotation ?? 0;
        // done covers a delivery whose targetSentRotation write the Game read may have missed.
        const waiting = (id: string) =>
          id === except ||
          (done.get(`${roundId}/${id}`) ?? -1) >= rotation ||
          [...pending].some(({ m }) => m.playerId === id && m.roundId === roundId && (m.targetRotation ?? -1) >= rotation);
        push(resendTargets(game, waiting).map(fresh));
      })
      .catch((err) => console.error('Target re-send failed:', err)));
  }

  async function deliver({ m, tries, seq }: Item): Promise<void> {
    const key = `${m.roundId}/${m.playerId}`;
    const overtaken = tries > 0 && m.targetRotation !== undefined && (delivered.get(key) ?? -1) > seq; // a newer Target was delivered
    // A failed read sends it anyway. A dropped one is replaced by the current Target, if the player still has none.
    if (m.targetRotation !== undefined && (overtaken || (await targetsHeld(m).catch(() => false)))) {
      if (!overtaken) void resend();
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
        return deliver({ m, tries, seq });
      }
      console.error(`Send to player ${m.playerId} failed:`, err);
      // A 4xx (the player blocked the bot, chat not found) fails the same way every time; a 429 without retry_after is retried.
      const blocked = err instanceof GrammyError && err.error_code >= 400 && err.error_code < 500 && err.error_code !== 429;
      if (!blocked && tries < RETRIES) {
        const next = { m, tries: tries + 1, seq };
        pending.add(next);
        setTimeout(() => push([next]), 1000 * 2 ** tries); // off the queue, so a failure never holds the rest
        return;
      }
      if (m.targetRotation === undefined) return;
      if (blocked) done.set(key, m.targetRotation); // not retried until the next Rotation
      else {
        done.delete(key); // an earlier delivery this Rotation (before an inherited Target) no longer counts
        setTimeout(() => void resend(undefined, m.playerId), RESEND_AFTER_MS);
      }
      return void resend(m.playerId);
    }
    if (m.targetRotation === undefined) return;
    done.set(key, m.targetRotation);
    delivered.set(key, seq);
    await recordTargetSent(m).catch((err) => console.error('Recording targetSentRotation failed:', err));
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
    resend: () => resend(),
  };
}
