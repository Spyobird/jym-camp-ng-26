import { serve } from '@hono/node-server';
import { Firestore } from '@google-cloud/firestore';
import { createApp } from './web/app.ts';
import { createBot } from './bot/bot.ts';
import { playerStore } from './store/players.ts';
import { namelistStore } from './store/namelist.ts';
import { photoStore } from './store/photos.ts';
import { portalMessageStore, splitSend } from './store/portalMessages.ts';
import { recordTargetSent, roundStore, targetsHeld } from './store/rounds.ts';
import { createSendQueue, photoSender, reason } from './bot/sendQueue.ts';
import { startDriver } from './driver.ts';
import { liveCache } from './store/live.ts';
import { startTransport } from './bot/transport.ts';

function setting(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing setting ${name}: see .env.example`);
  return value;
}

// With FIRESTORE_EMULATOR_HOST set, the client talks to the emulator.
const db = new Firestore({ projectId: setting('FIRESTORE_PROJECT_ID') });
const cache = liveCache(db); // before the bot, which searches its Namelist
const portalMessages = portalMessageStore(db);
const rounds = roundStore(db, splitSend((m) => queue.send(m), portalMessages.send)); // the queue needs the bot, which needs rounds
const photos = photoStore(db);
const players = playerStore(db);
const sendText = photoSender({ ...photos, ready: cache.ready, entry: (entryId) => cache.state().namelist[entryId] }); // one, so a photo uploads once
const bot = createBot(setting('BOT_TOKEN'), players, rounds, cache, sendText, process.env.PUBLIC_BASE_URL);
const queue = createSendQueue(bot.api, (m) => recordTargetSent(db, m), (m) => targetsHeld(db, m), () => rounds.current(), sendText);
startDriver(() => cache.state().round, rounds, () => queue.resend()); // the re-send runs after the driver's boot run
// The bot's username, for the desk's join links. Not awaited: grammY retries getMe forever on a Telegram outage, which must
// not keep the server from starting. Polling and the webhook path init on their own; the join-QR route answers 503 until then.
void bot.init().catch((err) => console.error('getMe failed:', reason(err)));
const botUsername = () => (bot.isInited() ? bot.botInfo.username : undefined);
const app = createApp({ adminPasscode: setting('ADMIN_PASSCODE'), db, namelist: namelistStore(db), players, photos, rounds, cache, botUsername, publicBaseUrl: process.env.PUBLIC_BASE_URL || undefined });
await startTransport(bot, app, process.env); // before serve: it adds the webhook route
const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port }, () => console.log(`Night Game on http://localhost:${port} (/admin, /board, /play)`));

bot.api.setMyCommands([{ command: 'code', description: 'Show my code' }]).catch((err) => console.error('setMyCommands failed:', reason(err))); // a Telegram blip must not stop boot