import { afterEach, expect, it, vi } from 'vitest';
import { Api, InputFile } from 'grammy';
import { createSendQueue } from './sendQueue.ts';
import type { Outbound } from './sendQueue.ts';
import { qrPng } from './qr.ts';

afterEach(() => vi.useRealTimers());

it('waits retry_after on a 429, then delivers and records targetSentRotation 0 for a Round start message only', async () => {
  vi.useFakeTimers();
  const api = new Api('123:test');
  const sent: { at: number; payload: unknown }[] = [];
  api.config.use(async (_prev, _method, payload) => {
    sent.push({ at: Date.now(), payload });
    const tooMany = { ok: false, error_code: 429, description: 'Too Many Requests: retry after 3', parameters: { retry_after: 3 } };
    return (sent.length === 1 ? tooMany : { ok: true, result: {} }) as never;
  });
  const recorded: Outbound[] = [];
  const queue = createSendQueue(api, async (m) => recorded.push(m));
  const start = { playerId: '1', roundId: 'r1', chatId: 101, text: '🎯 Deathmatch is live.\nYour Target: Ben K', targetRotation: 0 };
  const notice = { playerId: '2', roundId: 'r1', chatId: 102, text: '🕶 A notice' };

  const t0 = Date.now();
  queue.send([start, notice]);
  await vi.advanceTimersByTimeAsync(2999);
  expect(sent).toHaveLength(1);
  expect(recorded).toEqual([]);

  await vi.advanceTimersByTimeAsync(1000);
  expect(sent.map((s) => s.at - t0)).toEqual([0, 3000, 3040]); // the retry after 3 s, then the next one paced
  expect(sent.map((s) => s.payload)).toEqual([
    { chat_id: 101, text: start.text },
    { chat_id: 101, text: start.text },
    { chat_id: 102, text: notice.text },
  ]);
  expect(recorded).toEqual([start]);
});

it('sends a message with a qr as a protected PNG photo captioned with its text', async () => {
  const api = new Api('123:test');
  const sent: { method: string; payload: Record<string, unknown> }[] = [];
  api.config.use(async (_prev, method, payload) => {
    sent.push({ method, payload: payload as Record<string, unknown> });
    return { ok: true, result: {} } as never;
  });
  const caption = "💀 Ben K\nHold this up for your Hitman's camera. It burns in 2 minutes.";
  createSendQueue(api, async () => {}).send([{ playerId: '2', roundId: 'r1', chatId: 102, text: caption, qr: 'https://t.me/night_game_bot?start=abc' }]);
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ method: 'sendPhoto', payload: { chat_id: 102, caption, protect_content: true, photo: expect.any(InputFile) } });
  expect(qrPng('x').subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
});

it('adds the [Show my code] button to a message that asks for it', async () => {
  const api = new Api('123:test');
  const sent: unknown[] = [];
  api.config.use(async (_prev, _method, payload) => {
    sent.push(payload);
    return { ok: true, result: {} } as never;
  });
  const text = '❌ Your code burned out. Tap Show my code again.';
  createSendQueue(api, async () => {}).send([{ playerId: '2', roundId: 'r1', chatId: 102, text, showMyCode: true }]);
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toEqual({ chat_id: 102, text, reply_markup: { inline_keyboard: [[{ text: 'Show my code', callback_data: 'code' }]] } });
});
