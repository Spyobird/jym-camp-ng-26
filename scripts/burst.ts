// Burst test (ticket 40, test-checklist line 67): 50 messages through the real send queue to test accounts, with the
// time each was accepted by Telegram. Run by hand, never during a Round:
//   BURST_CHAT_IDS=111111,222222 node --env-file=.env scripts/burst.ts
// With BURST_ENTRY_ID=<a Namelist entry with a photo> each message carries that photo, as a Target's: by its file_id, after
// one upload if it has none yet (that needs FIRESTORE_PROJECT_ID, and stores the file_id).
// It only sends, so it does not take the bot away from a deployed webhook.
import { Api } from 'grammy';
import { Firestore } from '@google-cloud/firestore';
import { createSendQueue, photoSender } from '../src/bot/sendQueue.ts';
import { photoStore } from '../src/store/photos.ts';
import type { Entry } from '../src/store/namelist.ts';

const chatIds = (process.env.BURST_CHAT_IDS ?? '').split(',').filter(Boolean).map(Number);
if (!process.env.BOT_TOKEN || !chatIds.length) throw new Error('Set BOT_TOKEN and BURST_CHAT_IDS (comma-separated test chat IDs)');

const api = new Api(process.env.BOT_TOKEN);
const startedAt = Date.now();
let accepted = 0;
api.config.use(async (prev, method, payload, signal) => {
  const result = await prev(method, payload, signal);
  if ((method === 'sendMessage' || method === 'sendPhoto') && result.ok) console.log(`${++accepted}/50 accepted at +${Date.now() - startedAt} ms`);
  return result;
});
process.on('exit', () => console.log(`${accepted}/50 accepted in ${Date.now() - startedAt} ms`));

const entryId = process.env.BURST_ENTRY_ID;
let sendText = photoSender();
if (entryId) {
  const db = new Firestore({ projectId: process.env.FIRESTORE_PROJECT_ID });
  const entry = (await db.doc(`namelist/${entryId}`).get()).data() as Entry | undefined;
  if (!entry?.photoAt) throw new Error(`Namelist entry ${entryId} has no photo`);
  sendText = photoSender({ ...photoStore(db), entry: () => entry });
}

createSendQueue(api, async () => {}, undefined, undefined, sendText).send(
  Array.from({ length: 50 }, (_, i) => {
    const chatId = chatIds[i % chatIds.length];
    return { playerId: String(chatId), roundId: 'burst', chatId, text: `Burst test ${i + 1}/50`, targetRotation: 0, photoEntryId: entryId }; // as a Rotation burst: the Target path
  }),
);
