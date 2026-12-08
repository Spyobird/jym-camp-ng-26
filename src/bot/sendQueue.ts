import { GrammyError, InputFile } from 'grammy';
import type { Api } from 'grammy';
import { qrPng } from './qr.ts';

// One message to one player in a Round. targetRotation: the Rotation of the Target it carries, if it carries one.
// qr: text to send as a QR code photo, with text as its caption.
export type Outbound = { playerId: string; roundId: string; chatId: number; text: string; targetRotation?: number; qr?: string };

// Default, not in the spec (Open questions, bot 20): about 25 messages a second overall, so 50 go out in about 2 seconds.
const GAP_MS = 1000 / 25;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// The one in-process send queue. recordTargetSent is called once a Target-carrying message is delivered.
export function createSendQueue(api: Api, recordTargetSent: (m: Outbound) => Promise<unknown>) {
  const queue: Outbound[] = [];
  let draining = false;

  async function deliver(m: Outbound): Promise<void> {
    try {
      if (m.qr) await api.sendPhoto(m.chatId, new InputFile(qrPng(m.qr), 'code.png'), { caption: m.text, protect_content: true });
      else await api.sendMessage(m.chatId, m.text);
    } catch (err) {
      const retryAfter = err instanceof GrammyError ? err.parameters.retry_after : undefined;
      // shortcut: other failures are dropped; ticket 39 retries them and re-sends Targets.
      if (retryAfter === undefined) return console.error(`Send to player ${m.playerId} failed:`, err);
      await sleep(retryAfter * 1000); // a 429 holds the whole queue, since the limit is the bot's
      return deliver(m);
    }
    if (m.targetRotation !== undefined) await recordTargetSent(m).catch((err) => console.error('Recording targetSentRotation failed:', err));
  }

  async function drain() {
    draining = true;
    while (queue.length) {
      await deliver(queue.shift()!);
      await sleep(GAP_MS);
    }
    draining = false;
  }

  return {
    send(messages: Outbound[]) {
      queue.push(...messages);
      if (!draining) void drain();
    },
  };
}
