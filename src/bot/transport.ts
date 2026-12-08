import { webhookCallback } from 'grammy';
import type { Bot } from 'grammy';
import type { Hono } from 'hono';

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
  app.post(WEBHOOK_PATH, webhookCallback(bot, 'hono', { secretToken }));
  // The first deploy has no URL yet: it comes up so the URL can be read, then the next deploy registers it.
  if (!env.PUBLIC_BASE_URL) return console.warn('PUBLIC_BASE_URL not set: webhook not registered');
  // Pending updates are kept: after an outage Telegram re-delivers them (spec, Service outage procedure).
  await bot.api.setWebhook(`${env.PUBLIC_BASE_URL}${WEBHOOK_PATH}`, { secret_token: secretToken });
  console.log(`Bot webhook registered at ${env.PUBLIC_BASE_URL}${WEBHOOK_PATH}`);
}
