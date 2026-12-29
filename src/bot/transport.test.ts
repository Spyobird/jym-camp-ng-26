import { inspect } from 'node:util';
import { afterEach, expect, it, vi } from 'vitest';
import { Bot } from 'grammy';
import { Hono } from 'hono';
import { startTransport } from './transport.ts';

afterEach(() => (vi.useRealTimers(), vi.restoreAllMocks()));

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
  await vi.waitFor(() => expect(error).toHaveBeenCalledWith('setWebhook failed:', expect.anything())); // boot does not wait for it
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

it('a handler that fails after the 10 s timeout is only logged, not an unhandled rejection that stops the process', async () => {
  vi.useFakeTimers();
  const { bot, app, handled } = setup();
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const unhandled = vi.fn();
  const others = process.listeners('unhandledRejection');
  process.removeAllListeners('unhandledRejection').on('unhandledRejection', unhandled);
  try {
    await startTransport(bot, app, webhookEnv);
    handled.mockImplementation(() => new Promise((_resolve, reject) => setTimeout(() => reject(new Error('late')), 11_000)));
    const answer = post(app, 's3cret_-x');
    await vi.advanceTimersByTimeAsync(12_000);
    expect((await answer).status).toBe(200);
    vi.useRealTimers();
    await new Promise((resolve) => setTimeout(resolve, 20)); // Node reports an unhandled rejection after the microtasks
    expect(unhandled).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledExactlyOnceWith('Bot handler failed:', expect.stringContaining('late'));
  } finally {
    process.removeAllListeners('unhandledRejection');
    for (const listener of others) process.on('unhandledRejection', listener);
  }
});

it('boot does not wait for setWebhook', async () => {
  const { bot, app } = setup();
  bot.api.config.use(() => new Promise(() => {})); // Telegram never answers
  const booted = startTransport(bot, app, webhookEnv).then(() => 'booted');
  expect(await Promise.race([booted, new Promise((resolve) => setTimeout(resolve, 500, 'still waiting'))])).toBe('booted');
});

it('a failed handler or setWebhook logs no message text, token or webhook secret', async () => {
  const { bot, app, handled } = setup();
  bot.api.config.use(async () => ({ ok: false, error_code: 502, description: 'Bad Gateway' }) as never);
  handled.mockImplementation((ctx) => ctx.reply('Your Target: Ben K'));
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  await startTransport(bot, app, webhookEnv);
  await post(app, 's3cret_-x');
  await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(2));
  const logged = inspect(error.mock.calls, { depth: 10 });
  expect(logged).toContain('502: Bad Gateway');
  expect(logged).not.toMatch(/Ben K|123:test|s3cret/);
});
