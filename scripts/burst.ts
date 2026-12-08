// Burst test (ticket 40, test-checklist line 67): 50 messages through the real send queue to test accounts, with the
// time each was accepted by Telegram. Run by hand, never during a Round:
//   BURST_CHAT_IDS=111111,222222 node --env-file=.env scripts/burst.ts
// It only sends, so it does not take the bot away from a deployed webhook.
import { Api } from 'grammy';
import { createSendQueue } from '../src/bot/sendQueue.ts';

const chatIds = (process.env.BURST_CHAT_IDS ?? '').split(',').filter(Boolean).map(Number);
if (!process.env.BOT_TOKEN || !chatIds.length) throw new Error('Set BOT_TOKEN and BURST_CHAT_IDS (comma-separated test chat IDs)');

const api = new Api(process.env.BOT_TOKEN);
const startedAt = Date.now();
let accepted = 0;
api.config.use(async (prev, method, payload, signal) => {
  const result = await prev(method, payload, signal);
  if (method === 'sendMessage' && result.ok) console.log(`${++accepted}/50 accepted at +${Date.now() - startedAt} ms`);
  return result;
});
process.on('exit', () => console.log(`${accepted}/50 accepted in ${Date.now() - startedAt} ms`));

createSendQueue(api, async () => {}).send(
  Array.from({ length: 50 }, (_, i) => {
    const chatId = chatIds[i % chatIds.length];
    return { playerId: String(chatId), roundId: 'burst', chatId, text: `Burst test ${i + 1}/50`, targetRotation: 0 }; // as a Rotation burst: the Target path
  }),
);
