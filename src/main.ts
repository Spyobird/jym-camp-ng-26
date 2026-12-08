import { serve } from '@hono/node-server';
import { Firestore } from '@google-cloud/firestore';
import { createApp } from './web/app.ts';
import { createBot } from './bot/bot.ts';

function setting(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing setting ${name}: see .env.example`);
  return value;
}

if ((process.env.TRANSPORT ?? 'polling') !== 'polling') throw new Error('TRANSPORT must be polling');

// With FIRESTORE_EMULATOR_HOST set, the client talks to the emulator.
const db = new Firestore({ projectId: setting('FIRESTORE_PROJECT_ID') });
const app = createApp({ adminPasscode: setting('ADMIN_PASSCODE'), db });
const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port }, () => console.log(`Night Game on http://localhost:${port} (/admin, /board)`));

createBot(setting('BOT_TOKEN')).start({ onStart: (me) => console.log(`Bot @${me.username} polling`) });
