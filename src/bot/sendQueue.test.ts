import { afterEach, expect, it, vi } from 'vitest';
import { Api, InputFile } from 'grammy';
import { createSendQueue } from './sendQueue.ts';
import type { Outbound } from './sendQueue.ts';
import { qrPng } from './qr.ts';
import { newTarget } from './messages.ts';
import type { Game, Round } from '../engine/round.ts';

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

it('does not send a queued Target message once its Round is held (a Pause committed); other messages still go', async () => {
  const api = new Api('123:test');
  const sent: unknown[] = [];
  api.config.use(async (_prev, _method, payload) => {
    sent.push((payload as { text: string }).text);
    return { ok: true, result: {} } as never;
  });
  const recorded: Outbound[] = [];
  createSendQueue(api, async (m) => recorded.push(m), async () => true).send([
    { playerId: '1', roundId: 'r1', chatId: 101, text: '🎯 New Target\nBen K', targetRotation: 2 },
    { playerId: '1', roundId: 'r1', chatId: 101, text: '⏸ PAUSED.' },
  ]);
  await vi.waitFor(() => expect(sent).toEqual(['⏸ PAUSED.']));
  expect(recorded).toEqual([]);
});

it('a held Kill by scan with an inherited Target still sends its Kill line, without the Target', async () => {
  const { api, sent } = stubApi();
  const recorded: Outbound[] = [];
  const kill = "✅ Ben K is down. That's 3.";
  createSendQueue(api, async (m) => recorded.push(m), async () => true).send([
    { playerId: '1', roundId: 'r1', chatId: 101, text: `${kill}\n${newTarget('Cal M')}`, targetRotation: 2, textIfHeld: kill },
  ]);
  await vi.waitFor(() => expect(sent.map((s) => s.text)).toEqual([kill]));
  expect(recorded).toEqual([]);
});

// A stub Telegram that records each send; fail(chatId) gives an error reply for it, or nothing to accept it.
function stubApi(fail: (chatId: number) => object | undefined = () => undefined) {
  const api = new Api('123:test');
  const sent: { at: number; chatId: number; text: string }[] = [];
  api.config.use(async (_prev, _method, payload) => {
    const { chat_id, text } = payload as { chat_id: number; text: string };
    sent.push({ at: Date.now(), chatId: chat_id, text });
    return (fail(chat_id) ?? { ok: true, result: {} }) as never;
  });
  return { api, sent };
}

// Ann A (1) and Ben K (2) hunt each other; targetSentRotation per player.
const twoPlayers = (currentRotation: number, targetSent: Record<string, number>): Game => ({
  config: { currentRoundId: 'r1' },
  round: { state: 'In play', currentRotation, ring: ['1', '2'] } as Round,
  participants: Object.fromEntries(['1', '2'].map((id) => [id, { state: 'alive', kills: 0, recentHitmen: [], targetSentRotation: targetSent[id] }])),
  roster: [
    { id: '1', name: 'Ann A', chatId: 101 },
    { id: '2', name: 'Ben K', chatId: 102 },
  ],
});
const targetFor1 = (rotation: number): Outbound => ({ playerId: '1', roundId: 'r1', chatId: 101, text: newTarget('Ben K'), targetRotation: rotation });
const settle = () => new Promise((resolve) => setTimeout(resolve, 200));

it('drops a queued Target message for an older Rotation; the later Rotation message goes', async () => {
  const { api, sent } = stubApi();
  const game = twoPlayers(2, { '2': 2 });
  const recorded: Outbound[] = [];
  const queue = createSendQueue(api, async (m) => recorded.push(m), async (m) => m.targetRotation! < game.round!.currentRotation, async () => game);
  queue.send([{ ...targetFor1(1), text: newTarget('Old T') }, targetFor1(2)]);
  await vi.waitFor(() => expect(recorded).toEqual([targetFor1(2)]));
  expect(sent.map((s) => [s.chatId, s.text])).toEqual([[101, newTarget('Ben K')]]);
});

it('a 403 is not retried, not even by a re-send, until the next Rotation', async () => {
  const blocked = { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' };
  const { api, sent } = stubApi((chatId) => (chatId === 101 ? blocked : undefined));
  const game = twoPlayers(1, { '2': 1 });
  const queue = createSendQueue(api, async () => {}, async () => false, async () => game);
  queue.send([targetFor1(1)]);
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  await queue.resend();
  await settle();
  expect(sent).toHaveLength(1);

  game.round!.currentRotation = 2;
  game.participants['2'].targetSentRotation = 2;
  queue.send([targetFor1(2)]);
  await vi.waitFor(() => expect(sent).toHaveLength(2));
  await settle();
  expect(sent.map((s) => s.chatId)).toEqual([101, 101]);
});

it('other failures of a message without a Target get 3 retries with backoff, without holding the queue', async () => {
  vi.useFakeTimers();
  const serverError = { ok: false, error_code: 500, description: 'Internal Server Error' };
  const { api, sent } = stubApi((chatId) => (chatId === 101 ? serverError : undefined));
  const queue = createSendQueue(api, async () => {});
  const t0 = Date.now();
  queue.send([
    { playerId: '1', roundId: 'r1', chatId: 101, text: '⏸ PAUSED.' },
    { playerId: '2', roundId: 'r1', chatId: 102, text: '🕶 A notice' },
  ]);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(sent.map((s) => [s.chatId, s.at - t0])).toEqual([
    [101, 0],
    [102, 40],
    [101, 1000],
    [101, 3000],
    [101, 7000],
  ]);
});

it('a failed Target message is not retried itself: one re-send 10 s later sends every failed player their current Target', async () => {
  vi.useFakeTimers();
  const serverError = { ok: false, error_code: 500, description: 'Internal Server Error' };
  const { api, sent } = stubApi(() => (sent.length <= 50 ? serverError : undefined)); // the first 50 sends fail fast
  const ids = Array.from({ length: 50 }, (_, i) => String(i + 1));
  const game: Game = {
    config: { currentRoundId: 'r1' },
    round: { state: 'In play', currentRotation: 1, ring: ids } as Round,
    participants: Object.fromEntries(ids.map((id) => [id, { state: 'alive', kills: 0, recentHitmen: [], targetSentRotation: 0 }])),
    roster: ids.map((id) => ({ id, name: `P${id}`, chatId: Number(id) })),
  };
  const readGame = vi.fn(async () => game);
  const queue = createSendQueue(api, async () => {}, async () => false, readGame);
  const t0 = Date.now();
  queue.send(ids.map((id) => ({ playerId: id, roundId: 'r1', chatId: Number(id), text: 'stale', targetRotation: 1 })));
  await vi.advanceTimersByTimeAsync(9_999);
  expect(sent).toHaveLength(50);
  expect(readGame).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(60_000);
  expect(readGame).toHaveBeenCalledTimes(1);
  expect(sent[50].at - t0).toBe(10_000);
  expect(sent.slice(50).map((s) => s.text).sort()).toEqual(ids.map((id) => newTarget(`P${(Number(id) % 50) + 1}`)).sort());
});

it('a 4xx other than 429 (chat not found) is not retried, not even by a re-send', async () => {
  vi.useFakeTimers();
  const notFound = { ok: false, error_code: 400, description: 'Bad Request: chat not found' };
  const { api, sent } = stubApi((chatId) => (chatId === 101 ? notFound : undefined));
  const queue = createSendQueue(api, async () => {}, async () => false, async () => twoPlayers(1, { '2': 1 }));
  queue.send([targetFor1(1)]);
  await vi.advanceTimersByTimeAsync(60_000);
  void queue.resend();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(sent).toHaveLength(1);
});

it('a failed Target never follows a newer Target for that player', async () => {
  vi.useFakeTimers();
  const serverError = { ok: false, error_code: 500, description: 'Internal Server Error' };
  let calls = 0;
  const { api, sent } = stubApi(() => (calls++ === 0 ? serverError : undefined));
  const queue = createSendQueue(api, async () => {});
  queue.send([{ ...targetFor1(1), text: newTarget('Old T') }]); // fails; not retried
  await vi.advanceTimersByTimeAsync(100);
  queue.send([{ ...targetFor1(1), text: newTarget('Cal M') }]); // an Inherited Target, same Rotation
  await vi.advanceTimersByTimeAsync(10_000);
  expect(sent.map((s) => s.text)).toEqual([newTarget('Old T'), newTarget('Cal M')]);
});

it('a failed Kill by scan with a Target retries its Kill line alone, without the Target', async () => {
  vi.useFakeTimers();
  const serverError = { ok: false, error_code: 500, description: 'Internal Server Error' };
  let calls = 0;
  const { api, sent } = stubApi(() => (calls++ === 0 ? serverError : undefined));
  const queue = createSendQueue(api, async () => {});
  const kill = "✅ Ben K is down. That's 3.";
  queue.send([{ ...targetFor1(1), text: `${kill}\n${newTarget('Old T')}`, textIfHeld: kill }]); // fails; the Kill line alone is retried 1 s later
  await vi.advanceTimersByTimeAsync(100);
  queue.send([{ ...targetFor1(1), text: newTarget('Cal M') }]);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(sent.map((s) => s.text)).toEqual([`${kill}\n${newTarget('Old T')}`, newTarget('Cal M'), kill]);
});

it('a failed inherited Target is re-sent 10 s later, though the Rotation Target was delivered and recorded', async () => {
  vi.useFakeTimers();
  const serverError = { ok: false, error_code: 500, description: 'Internal Server Error' };
  let calls = 0;
  const { api, sent } = stubApi(() => (++calls === 2 ? serverError : undefined)); // the inherited Target fails
  const game = twoPlayers(1, { '1': 1, '2': 1 }); // the Rotation Target's record overwrote the owed marker
  const queue = createSendQueue(api, async () => {}, async () => false, async () => game);
  queue.send([targetFor1(1)]);
  await vi.advanceTimersByTimeAsync(100);
  queue.send([{ ...targetFor1(1), text: newTarget('Cal M') }]);
  await vi.advanceTimersByTimeAsync(9_000);
  expect(sent).toHaveLength(2);
  await vi.advanceTimersByTimeAsync(2_000);
  expect(sent.map((s) => s.text).at(-1)).toBe(newTarget('Ben K')); // the current Target, read at re-send time
  await vi.advanceTimersByTimeAsync(60_000);
  expect(sent).toHaveLength(3); // once
});

it('a failed Game read in the re-send tries again 10 s later', async () => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const serverError = { ok: false, error_code: 500, description: 'Internal Server Error' };
  let calls = 0;
  const { api, sent } = stubApi(() => (calls++ === 0 ? serverError : undefined));
  const readGame = vi.fn(async () => twoPlayers(1, { '2': 1 }));
  readGame.mockRejectedValueOnce(new Error('UNAVAILABLE'));
  createSendQueue(api, async () => {}, async () => false, readGame).send([targetFor1(1)]);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(readGame).toHaveBeenCalledTimes(2);
  expect(sent.map((s) => s.at - sent[0].at)).toEqual([0, 20_000]);
  vi.restoreAllMocks();
});

it('a Target that fails during the re-send Game read is not answered from that stale read', async () => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const serverError = { ok: false, error_code: 500, description: 'Internal Server Error' };
  let calls = 0;
  const { api, sent } = stubApi(() => (calls++ < 2 ? serverError : undefined));
  const slowRead = async () => (await new Promise((r) => setTimeout(r, 1000)), twoPlayers(1, { '2': 1 }));
  const queue = createSendQueue(api, async () => {}, async () => false, slowRead);
  queue.send([targetFor1(1)]); // fails; the re-send's read runs from 10 s to 11 s
  await vi.advanceTimersByTimeAsync(10_500);
  queue.send([{ ...targetFor1(1), text: newTarget('Cal M') }]); // an inherited Target, fails during the read
  await vi.advanceTimersByTimeAsync(5_000);
  expect(sent).toHaveLength(2); // the stale read sent nothing
  await vi.advanceTimersByTimeAsync(10_000);
  expect(sent).toHaveLength(3); // the re-send that failure armed did
  vi.restoreAllMocks();
});
