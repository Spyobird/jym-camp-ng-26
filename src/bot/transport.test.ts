import { afterEach, expect, it, vi } from 'vitest';
import { Bot } from 'grammy';
import { Hono } from 'hono';
import { startTransport } from './transport.ts';

afterEach(() => vi.restoreAllMocks());

function setup() {
  const bot = new Bot('123:test');
  bot.botInfo = { id: 1, is_bot: true, first_name: 'Night Game', username: 'night_game_bot' } as typeof bot.botInfo;
  const calls: [string, unknown][] = [];
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push([method, payload]);
    return { ok: true, result: true } as never;
  });
  const handled = vi.fn();
  bot.on('message', handled);
  const start = vi.spyOn(bot, 'start').mockResolvedValue();
  return { bot, app: new Hono(), calls, handled, start };
}

const update = { update_id: 1, message: { message_id: 1, date: 0, chat: { id: 42, type: 'private', first_name: 'Ana' }, from: { id: 42, is_bot: false, first_name: 'Ana' }, text: 'hi' } };
const post = (app: Hono, secret?: string) =>
  app.request('/telegram', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(secret && { 'X-Telegram-Bot-Api-Secret-Token': secret }) },
    body: JSON.stringify(update),
  });
const webhookEnv = { TRANSPORT: 'webhook', WEBHOOK_SECRET: 's3cret_-x', PUBLIC_BASE_URL: 'https://night.example.run.app' };

it('rejects a webhook call without the right secret and runs no handler; handles one with it', async () => {
  const { bot, app, handled } = setup();
  await startTransport(bot, app, webhookEnv);

  expect((await post(app)).status).toBe(401);
  expect((await post(app, 'wrong')).status).toBe(401);
  expect(handled).not.toHaveBeenCalled();

  expect((await post(app, 's3cret_-x')).status).toBe(200);
  expect(handled).toHaveBeenCalledTimes(1);
});

it('a handler that throws still answers 200, so Telegram does not re-send the update', async () => {
  const { bot, app, handled } = setup();
  handled.mockRejectedValue(new Error('boom'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await startTransport(bot, app, webhookEnv);
  expect((await post(app, 's3cret_-x')).status).toBe(200);
  expect(handled).toHaveBeenCalledTimes(1);
  expect((await post(app, 'wrong')).status).toBe(401);
});

it('a failed setWebhook is logged and does not stop boot', async () => {
  const { bot, app } = setup();
  bot.api.config.use(async () => ({ ok: false, error_code: 502, description: 'Bad Gateway' }) as never);
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  await startTransport(bot, app, webhookEnv);
  expect(error).toHaveBeenCalledWith('setWebhook failed:', expect.anything());
  expect((await post(app, 's3cret_-x')).status).toBe(200);
});

it('webhook mode registers the webhook at startup with the configured URL and secret, and does not poll', async () => {
  const { bot, app, calls, start } = setup();
  await startTransport(bot, app, webhookEnv);
  expect(calls).toEqual([['setWebhook', { url: 'https://night.example.run.app/telegram', secret_token: 's3cret_-x' }]]);
  expect(start).not.toHaveBeenCalled();
});

it('polling mode (the default) polls, registers no webhook and has no webhook route', async () => {
  for (const env of [{}, { TRANSPORT: 'polling' }]) {
    const { bot, app, calls, start } = setup();
    await startTransport(bot, app, env);
    expect(start).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([]);
    expect((await post(app, 's3cret_-x')).status).toBe(404);
  }
  const { bot, app } = setup();
  await expect(startTransport(bot, app, { TRANSPORT: 'webook' })).rejects.toThrow('TRANSPORT must be polling or webhook');
});
