import { serve } from '@hono/node-server';
import { Firestore } from '@google-cloud/firestore';
import { createApp } from './web/app.ts';
import { createBot } from './bot/bot.ts';
import { playerStore } from './store/players.ts';
import { namelistStore } from './store/namelist.ts';
import { photoStore } from './store/photos.ts';
import { recordTargetSent, roundStore, targetsHeld } from './store/rounds.ts';
import { createSendQueue } from './bot/sendQueue.ts';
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
const players = playerStore(db);
const rounds = roundStore(db, (messages) => queue.send(messages)); // the queue needs the bot, which needs rounds
const bot = createBot(setting('BOT_TOKEN'), players, rounds);
const queue = createSendQueue(bot.api, (m) => recordTargetSent(db, m), (m) => targetsHeld(db, m), () => rounds.current());
const cache = liveCache(db);
startDriver(() => cache.state().round, rounds, () => queue.resend()); // the re-send runs after the driver's boot run
const app = createApp({ adminPasscode: setting('ADMIN_PASSCODE'), db, players, namelist: namelistStore(db), photos: photoStore(db), send: (messages) => queue.send(messages), rounds, cache });
await startTransport(bot, app, process.env); // before serve: it adds the webhook route
const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port }, () => console.log(`Night Game on http://localhost:${port} (/admin, /board)`));

bot.api.setMyCommands([{ command: 'code', description: 'Show my code' }]).catch(console.error); // a Telegram blip must not stop boot