import { webhookCallback } from 'grammy';
import type { Bot } from 'grammy';
import type { Hono } from 'hono';
import { reason } from './sendQueue.ts';

export const WEBHOOK_PATH = '/telegram';

// Spec, Bot transport: TRANSPORT=webhook on Cloud Run, polling (the default) on localhost. Call it before the server
// takes requests, since Hono cannot add a route once it has routed one.
export async function startTransport(bot: Bot, app: Hono, env: Record<string, string | undefined>) {
  const transport = env.TRANSPORT ?? 'polling';
  if (transport === 'polling') return void bot.start({ onStart: (me) => console.log(`Bot @${me.username} polling`) });
  if (transport !== 'webhook') throw new Error('TRANSPORT must be polling or webhook');
  const secretToken = env.WEBHOOK_SECRET;
  if (!secretToken) throw new Error('Missing setting WEBHOOK_SECRET: see .env.example');
  // grammY answers 401 and runs no handler unless X-Telegram-Bot-Api-Secret-Token matches.
  // A handler error or a handler past 10 s still answers 200 (the handler runs on), so Telegram does not re-send the update.
  // The failure is caught here, not around the callback: grammY leaves one that comes after the 10 s unhandled, which stops the process.
  const handleUpdate = bot.handleUpdate.bind(bot);
  bot.handleUpdate = (...args) => handleUpdate(...args).catch((err) => console.error('Bot handler failed:', reason(err)));
  const handle = webhookCallback(bot, 'hono', { secretToken, onTimeout: 'return' });
  app.post(WEBHOOK_PATH, (c) => handle(c).catch((err) => (console.error('Webhook call failed:', reason(err)), c.body(null, 200))));
  // The first deploy has no URL yet: it comes up so the URL can be read, then the next deploy registers it.
  if (!env.PUBLIC_BASE_URL) return console.warn('PUBLIC_BASE_URL not set: webhook not registered');
  // Pending updates are kept: after an outage Telegram re-delivers them (spec, Service outage procedure).
  // A failure is logged, not fatal: the webhook set by the last good boot stays registered. Not awaited, so a slow Telegram
  // never holds up the panel and the board.
  void bot.api
    .setWebhook(`${env.PUBLIC_BASE_URL}${WEBHOOK_PATH}`, { secret_token: secretToken })
    .then(() => console.log(`Bot webhook registered at ${env.PUBLIC_BASE_URL}${WEBHOOK_PATH}`), (err) => console.error('setWebhook failed:', reason(err)));
}
