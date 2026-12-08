import { serve } from '@hono/node-server';
import { Firestore } from '@google-cloud/firestore';
import { createApp } from './web/app.ts';
import { createBot } from './bot/bot.ts';
import { playerStore } from './store/players.ts';

function setting(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing setting ${name}: see .env.example`);
  return value;
}

if ((process.env.TRANSPORT ?? 'polling') !== 'polling') throw new Error('TRANSPORT must be polling');

// With FIRESTORE_EMULATOR_HOST set, the client talks to the emulator.
const db = new Firestore({ projectId: setting('FIRESTORE_PROJECT_ID') });
const players = playerStore(db);
const bot = createBot(setting('BOT_TOKEN'), players);
const app = createApp({ adminPasscode: setting('ADMIN_PASSCODE'), db, players, send: (chatId, text) => bot.api.sendMessage(chatId, text) });
const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port }, () => console.log(`Night Game on http://localhost:${port} (/admin, /board)`));

bot.api.setMyCommands([{ command: 'code', description: 'Show my code' }]).catch(console.error); // a Telegram blip must not stop boot
bot.start({ onStart: (me) => console.log(`Bot @${me.username} polling`) });
