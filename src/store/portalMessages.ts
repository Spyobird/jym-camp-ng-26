import type { Firestore } from '@google-cloud/firestore';
import type { Outbound, TelegramMessage } from '../bot/sendQueue.ts';

// portalMessages/{playerId} is { messages: PortalMessage[] }: the bot's messages to a Portal player, shown on their page.
// Its own collection, because every command's transaction reads all of players. No command reads it.
export type PortalMessage = { at: number; text: string };

const KEPT = 20;

// The list rule: in order of at, one call's messages (which share an at) in their own order, the last 20.
export const addMessages = (stored: PortalMessage[], added: PortalMessage[]) => [...stored, ...added].sort((a, b) => a.at - b.at).slice(-KEPT);

export function portalMessageStore(db: Firestore) {
  return {
    // One transaction per player, all in parallel. Never rejects: a failed write is logged, and the page still shows the live state.
    // A message with a qr is not stored: the Show my code response carries it.
    async send(messages: Outbound[]): Promise<void> {
      const at = Date.now();
      const byPlayer = Map.groupBy(messages.filter((m) => !m.qr), (m) => m.playerId);
      await Promise.all(
        [...byPlayer].map(([playerId, added]) =>
          db
            .runTransaction(async (t) => {
              const ref = db.doc(`portalMessages/${playerId}`);
              const stored = ((await t.get(ref)).data() as { messages: PortalMessage[] } | undefined)?.messages ?? [];
              t.set(ref, { messages: addMessages(stored, added.map(({ text }) => ({ at, text }))) });
            })
            .catch((err) => console.error(`Storing messages for player ${playerId} failed:`, err)),
        ),
      );
    },
  };
}

// roundStore's send: messages with a chat go to the Telegram queue, the rest to the Portal store. Waits for neither, so
// neither can hold up the other.
export const splitSend = (telegram: (messages: TelegramMessage[]) => void, portal: (messages: Outbound[]) => Promise<void>) => (messages: Outbound[]) => {
  telegram(messages.filter((m): m is TelegramMessage => m.chatId !== null));
  void portal(messages.filter((m) => m.chatId === null));
};
