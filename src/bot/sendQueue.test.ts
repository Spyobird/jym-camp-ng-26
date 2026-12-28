import { inspect } from 'node:util';
import { afterEach, expect, it, vi } from 'vitest';
import { Api, InputFile } from 'grammy';
import { createSendQueue, photoSender } from './sendQueue.ts';
import type { Outbound, PhotoPath, TelegramMessage } from './sendQueue.ts';
import type { Entry } from '../store/namelist.ts';
import { qrPng } from './qr.ts';
import { newTarget, newTargetAlone } from './messages.ts';
import type { Game, Round } from '../engine/round.ts';

afterEach(() => vi.useRealTimers());

const KEYBOARD = { keyboard: [[{ text: '💀 Show my code' }]], is_persistent: true, resize_keyboard: true };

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
    { chat_id: 101, text: start.text, reply_markup: KEYBOARD },
    { chat_id: 101, text: start.text, reply_markup: KEYBOARD },
    { chat_id: 102, text: notice.text, reply_markup: KEYBOARD },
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
  const caption = "💀 Ben K\nThat's it, 47. Hold this up for your Hitman's camera. It burns in 2 minutes.";
  createSendQueue(api, async () => {}).send([{ playerId: '2', roundId: 'r1', chatId: 102, text: caption, qr: 'https://t.me/night_game_bot?start=abc' }]);
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ method: 'sendPhoto', payload: { chat_id: 102, caption, protect_content: true, photo: expect.any(InputFile), reply_markup: KEYBOARD } });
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
    { playerId: '1', roundId: 'r1', chatId: 101, text: '⏸ ROUND PAUSE.' },
  ]);
  await vi.waitFor(() => expect(sent).toEqual(['⏸ ROUND PAUSE.']));
  expect(recorded).toEqual([]);
});

it('a held Rotation message with Zone lines still sends its Zone lines, as text: no Target, no photo', async () => {
  const { api, calls } = photoApi();
  const recorded: Outbound[] = [];
  const zone = '⚠️ Field closes in 5 minutes. Begin your evac now, 47.';
  const sendText = photoSender(memoryPhotos({ e2: { photoAt: 1, photoFileId: 'ben' } }).photos);
  createSendQueue(api, async (m) => recorded.push(m), async () => true, undefined, sendText).send([
    { playerId: '1', roundId: 'r1', chatId: 101, text: `${zone}\n${newTarget('Ben K')}`, targetRotation: 2, textIfHeld: zone, photoEntryId: 'e2' },
  ]);
  await vi.waitFor(() => expect(calls).toEqual([{ method: 'sendMessage', payload: { chat_id: 101, text: zone, reply_markup: KEYBOARD } }]));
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
const targetFor1 = (rotation: number): TelegramMessage => ({ playerId: '1', roundId: 'r1', chatId: 101, text: newTarget('Ben K'), targetRotation: rotation });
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
    { playerId: '1', roundId: 'r1', chatId: 101, text: '⏸ ROUND PAUSE.' },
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
  expect(sent.slice(50).map((s) => s.text).sort()).toEqual(ids.map((id) => newTargetAlone(`P${(Number(id) % 50) + 1}`)).sort());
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

it('a failed Rotation message with Zone lines retries its Zone lines alone, without the Target', async () => {
  vi.useFakeTimers();
  const serverError = { ok: false, error_code: 500, description: 'Internal Server Error' };
  let calls = 0;
  const { api, sent } = stubApi(() => (calls++ === 0 ? serverError : undefined));
  const queue = createSendQueue(api, async () => {});
  const zone = '⚠️ Field closes in 5 minutes. Begin your evac now, 47.';
  queue.send([{ ...targetFor1(1), text: `${zone}\n${newTarget('Old T')}`, textIfHeld: zone }]); // fails; the Zone lines alone are retried 1 s later
  await vi.advanceTimersByTimeAsync(100);
  queue.send([{ ...targetFor1(1), text: newTarget('Cal M') }]);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(sent.map((s) => s.text)).toEqual([`${zone}\n${newTarget('Old T')}`, newTarget('Cal M'), zone]);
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
  expect(sent.map((s) => s.text).at(-1)).toBe(newTargetAlone('Ben K')); // the current Target, read at re-send time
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

// A stub Telegram that records each call; fail(method, payload) gives an error reply for it. An accepted sendPhoto returns two sizes.
function photoApi(fail: (method: string, payload: Record<string, unknown>) => object | undefined = () => undefined) {
  const api = new Api('123:test');
  const calls: { method: string; payload: Record<string, unknown> }[] = [];
  api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    const photo = [{ file_id: 'small' }, { file_id: 'large' }];
    return (fail(method, payload as Record<string, unknown>) ?? { ok: true, result: method === 'sendPhoto' ? { photo } : {} }) as never;
  });
  return { api, calls };
}

// In-memory stand-ins: the cache's Namelist entries, photos/{entryId}, and the file_id store with its photoAt check. A stored
// file_id is kept apart from the entries, as the cache would not have it back yet.
function memoryPhotos(entries: Record<string, Partial<Entry>>) {
  const stored: Record<string, string> = {};
  const cleared: string[] = [];
  const photos: PhotoPath = {
    entry: (id) => ({ photoAt: null, photoFileId: null, ...entries[id] }) as Entry,
    get: async (id) => ({ jpeg: new Uint8Array([0xff, 0xd8, 0xff]), takenAt: entries[id].photoAt! }),
    setFileId: async (id, photoAt, fileId) => {
      if (entries[id].photoAt === photoAt) stored[id] = fileId;
    },
    clearFileId: async (id, fileId) => {
      if (entries[id].photoFileId === fileId) cleared.push(fileId);
    },
  };
  return { photos, stored, cleared };
}
const BEN = { ...targetFor1(1), photoEntryId: 'e2' }; // Ann's Target, Ben K, with his entry

it('an entry with a file_id: sendPhoto with that file_id, the text as caption, protected', async () => {
  const { api, calls } = photoApi();
  const { photos } = memoryPhotos({ e2: { photoAt: 1, photoFileId: 'ben' } });
  createSendQueue(api, async () => {}, undefined, undefined, photoSender(photos)).send([BEN]);
  await vi.waitFor(() => expect(calls).toHaveLength(1));
  expect(calls[0]).toEqual({ method: 'sendPhoto', payload: { chat_id: 101, photo: 'ben', caption: newTarget('Ben K'), protect_content: true, reply_markup: KEYBOARD } });
});

it('the Show my code keyboard goes on a plain message and a Target photo; a message with [Show my code] carries that button only', async () => {
  const { api, calls } = photoApi();
  const { photos } = memoryPhotos({ e2: { photoAt: 1, photoFileId: 'ben' } });
  const burned = '❌ Your code burned out. Tap Show my code again.';
  createSendQueue(api, async () => {}, undefined, undefined, photoSender(photos)).send([
    { playerId: '2', roundId: 'r1', chatId: 102, text: '⏸ PAUSED.' },
    BEN,
    { playerId: '2', roundId: 'r1', chatId: 102, text: burned, showMyCode: true },
  ]);
  await vi.waitFor(() => expect(calls).toHaveLength(3));
  expect(calls.map((c) => [c.method, c.payload.reply_markup])).toEqual([
    ['sendMessage', KEYBOARD],
    ['sendPhoto', KEYBOARD],
    ['sendMessage', { inline_keyboard: [[{ text: 'Show my code', callback_data: 'code' }]] }],
  ]);
});

it('a photo with no file_id is uploaded once and the largest size stored; a second send right after reuses it', async () => {
  const { api, calls } = photoApi();
  const { photos, stored } = memoryPhotos({ e2: { photoAt: 1 } });
  const queue = createSendQueue(api, async () => {}, undefined, undefined, photoSender(photos));
  queue.send([BEN, { ...BEN, playerId: '3', chatId: 103 }]);
  await vi.waitFor(() => expect(calls).toHaveLength(2));
  expect(calls[0]).toMatchObject({ method: 'sendPhoto', payload: { chat_id: 101, photo: expect.any(InputFile), caption: newTarget('Ben K'), protect_content: true } });
  expect(calls[1]).toMatchObject({ method: 'sendPhoto', payload: { chat_id: 103, photo: 'large' } });
  expect(stored).toEqual({ e2: 'large' });
});

it('a retake between the upload and the store: the old file_id is not stored, and the next send uploads the new photo', async () => {
  const entries: Record<string, Partial<Entry>> = { e2: { photoAt: 1 } };
  const { api, calls } = photoApi((method) => void (method === 'sendPhoto' && (entries.e2 = { photoAt: 2 }))); // retaken during the upload
  const { photos, stored } = memoryPhotos(entries);
  const queue = createSendQueue(api, async () => {}, undefined, undefined, photoSender(photos));
  queue.send([BEN]);
  await vi.waitFor(() => expect(calls).toHaveLength(1));
  await settle();
  expect(stored).toEqual({});
  queue.send([BEN]);
  await vi.waitFor(() => expect(calls).toHaveLength(2));
  expect(calls[1].payload.photo).toBeInstanceOf(InputFile);
});

it('sendPhoto refused with 400: the file_id is cleared and the same text goes at once as text; a 403 is not retried', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const badFile = { ok: false, error_code: 400, description: 'Bad Request: wrong file identifier/HTTP URL specified' };
  const blocked = { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' };
  const { api, calls } = photoApi((method, payload) => (payload.chat_id === 102 ? blocked : method === 'sendPhoto' ? badFile : undefined));
  const { photos, cleared } = memoryPhotos({ e1: { photoAt: 1, photoFileId: 'ann' }, e2: { photoAt: 1, photoFileId: 'stale' } });
  const recorded: Outbound[] = [];
  const queue = createSendQueue(api, async (m) => recorded.push(m), async () => false, async () => twoPlayers(1, {}), photoSender(photos));
  queue.send([BEN]);
  await vi.waitFor(() => expect(recorded).toEqual([BEN]));
  expect(calls.map((c) => [c.method, c.payload.text ?? c.payload.caption])).toEqual([
    ['sendPhoto', newTarget('Ben K')],
    ['sendMessage', newTarget('Ben K')],
  ]);
  expect(cleared).toEqual(['stale']);

  queue.send([{ playerId: '2', roundId: 'r1', chatId: 102, text: newTarget('Ann A'), targetRotation: 1, photoEntryId: 'e1' }]);
  await vi.waitFor(() => expect(calls).toHaveLength(3));
  await queue.resend();
  await settle();
  expect(calls.map((c) => [c.method, c.payload.chat_id])).toEqual([
    ['sendPhoto', 101],
    ['sendMessage', 101],
    ['sendPhoto', 102],
  ]);
  vi.restoreAllMocks();
});

it('text over 1024 characters, and an entry with no photo, go by sendMessage', async () => {
  const { api, calls } = photoApi();
  const { photos } = memoryPhotos({ e2: { photoAt: 1, photoFileId: 'ben' }, e3: {} });
  const long = `${'⚠️ Zone '.repeat(150)}\n${newTarget('Ben K')}`;
  createSendQueue(api, async () => {}, undefined, undefined, photoSender(photos)).send([{ ...BEN, text: long }, { ...BEN, photoEntryId: 'e3' }]);
  await vi.waitFor(() => expect(calls).toHaveLength(2));
  expect(calls.map((c) => c.method)).toEqual(['sendMessage', 'sendMessage']);
});

it('a photo send before the cache has loaded waits for it, so a boot Target still carries its photo', async () => {
  const { api, calls } = photoApi();
  const { photos } = memoryPhotos({ e2: { photoAt: 1, photoFileId: 'ben' } });
  const loaded = Promise.withResolvers<void>();
  let cache: PhotoPath['entry'] = () => undefined; // empty until the snapshots arrive
  const sent = photoSender({ ...photos, ready: loaded.promise, entry: (id) => cache(id) })(api, 101, newTarget('Ben K'), 'e2');
  await settle();
  expect(calls).toEqual([]);
  cache = photos.entry;
  loaded.resolve();
  await sent;
  expect(calls.map((c) => [c.method, c.payload.photo])).toEqual([['sendPhoto', 'ben']]);
});

it('a photo read that hangs past 3 s sends the text instead', async () => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { api, calls } = photoApi();
  const { photos } = memoryPhotos({ e2: { photoAt: 1 } });
  const sent = photoSender({ ...photos, get: () => new Promise(() => {}) })(api, 101, newTarget('Ben K'), 'e2');
  await vi.advanceTimersByTimeAsync(2_999);
  expect(calls).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  await sent;
  expect(calls).toEqual([{ method: 'sendMessage', payload: { chat_id: 101, text: newTarget('Ben K') } }]);
  vi.restoreAllMocks();
});

// A stub Telegram that answers each send after ms; reply(chatId, nth) gives an error reply for the nth send, or nothing to accept it.
function slowApi(ms: number | ((nth: number) => number), reply: (chatId: number, nth: number) => object | undefined = () => undefined) {
  const api = new Api('123:test');
  const started: { at: number; chatId: number; text: string }[] = [];
  const answered: { at: number; chatId: number; text: string }[] = [];
  api.config.use(async (_prev, _method, payload) => {
    const { chat_id: chatId, text, caption } = payload as { chat_id: number; text?: string; caption?: string };
    const m = { chatId, text: text ?? caption! };
    const nth = started.push({ at: Date.now(), ...m });
    await new Promise((resolve) => setTimeout(resolve, typeof ms === 'number' ? ms : ms(nth)));
    answered.push({ at: Date.now(), ...m });
    return (reply(chatId, nth) ?? { ok: true, result: {} }) as never;
  });
  return { api, started, answered };
}
const SERVER_ERROR = { ok: false, error_code: 500, description: 'Internal Server Error' };
const plain = (id: number, text: string): TelegramMessage => ({ playerId: String(id), roundId: 'r1', chatId: id, text });
const codeFor = (id: number, text: string): TelegramMessage => ({ ...plain(id, text), qr: `https://t.me/night_game_bot?start=${text}` });

it("50 Targets with a 200 ms Telegram go out in under 4 s, 40 ms apart, and each player's messages stay in order", async () => {
  vi.useFakeTimers();
  const { api, started, answered } = slowApi(200);
  const ids = Array.from({ length: 50 }, (_, i) => i + 1);
  const recorded: Outbound[] = [];
  const queue = createSendQueue(api, async (m) => recorded.push(m));
  const t0 = Date.now();
  queue.send(ids.flatMap((id) => [plain(id, 'Kill'), { ...plain(id, 'Target'), targetRotation: 1 }]).slice(0, 4)); // two players with two messages each
  queue.send(ids.slice(2).map((id) => ({ ...plain(id, 'Target'), targetRotation: 1 })));
  await vi.advanceTimersByTimeAsync(4_000);
  expect(recorded).toHaveLength(50);
  expect(answered.at(-1)!.at - t0).toBeLessThan(4_000);
  for (let i = 1; i < started.length; i++) expect(started[i].at - started[i - 1].at).toBeGreaterThanOrEqual(40);
  for (const id of [1, 2]) {
    expect(started.filter((s) => s.chatId === id).map((s) => s.text)).toEqual(['Kill', 'Target']);
    expect(started.filter((s) => s.chatId === id)[1].at).toBeGreaterThanOrEqual(answered.find((s) => s.chatId === id)!.at); // after the first's reply
  }
});

it('a 429 with sends in flight holds everyone, then goes again before that player\'s next message', async () => {
  vi.useFakeTimers();
  const tooMany = { ok: false, error_code: 429, description: 'Too Many Requests: retry after 3', parameters: { retry_after: 3 } };
  const { api, started } = slowApi(100, (_chatId, nth) => (nth === 1 ? tooMany : undefined));
  const queue = createSendQueue(api, async () => {});
  const t0 = Date.now();
  queue.send([plain(1, 'a'), plain(1, 'b'), plain(2, 'c'), plain(3, 'd'), plain(4, 'e')]);
  await vi.advanceTimersByTimeAsync(3_099);
  expect(started.map((s) => s.text)).toEqual(['a', 'c', 'd']); // c and d had gone when the 429 came back at 100 ms
  await vi.advanceTimersByTimeAsync(1_000);
  expect(started.slice(3).map((s) => s.text)).toEqual(['a', 'e', 'b']);
  expect(started[3].at - t0).toBeGreaterThanOrEqual(3_100);
});

it('a 429 for the last message in the queue is sent again after the hold', async () => {
  vi.useFakeTimers();
  const tooMany = { ok: false, error_code: 429, description: 'Too Many Requests: retry after 3', parameters: { retry_after: 3 } };
  const { api, started } = slowApi(100, (_chatId, nth) => (nth === 1 ? tooMany : undefined));
  createSendQueue(api, async () => {}).send([plain(1, 'a')]);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(started.map((s) => s.text)).toEqual(['a', 'a']);
});

it('resend counts a Target in flight as pending, so nobody gets it twice', async () => {
  vi.useFakeTimers();
  const { api, started } = slowApi(1_000);
  const queue = createSendQueue(api, async () => {}, async () => false, async () => twoPlayers(1, { '1': 0, '2': 1 }));
  queue.send([targetFor1(1)]);
  await vi.advanceTimersByTimeAsync(500);
  void queue.resend();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(started).toHaveLength(1);
});

it("a player's queued code is dropped when a newer one is queued, also one waiting to retry or failing in flight", async () => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const queued = slowApi(200);
  const first = createSendQueue(queued.api, async () => {});
  first.send([plain(1, 'notice'), codeFor(1, 'old'), codeFor(2, 'other')]);
  first.send([codeFor(1, 'new')]);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(queued.started.map((s) => s.text)).toEqual(['notice', 'other', 'new']);

  for (const wait of [100, 500]) { // the old code is in flight, then waiting to retry
    const failing = slowApi(200, (_chatId, nth) => (nth === 1 ? SERVER_ERROR : undefined));
    const queue = createSendQueue(failing.api, async () => {});
    queue.send([codeFor(1, 'old')]);
    await vi.advanceTimersByTimeAsync(wait);
    queue.send([codeFor(1, 'new')]);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(failing.started.map((s) => s.text)).toEqual(['old', 'new']);
  }
  vi.restoreAllMocks();
});

it('a targetsHeld read that hangs sends the message after 3 s', async () => {
  vi.useFakeTimers();
  const { api, sent } = stubApi();
  createSendQueue(api, async () => {}, () => new Promise(() => {})).send([targetFor1(1), { ...plain(1, 'next') }]);
  await vi.advanceTimersByTimeAsync(2_900);
  expect(sent).toEqual([]);
  await vi.advanceTimersByTimeAsync(200);
  expect(sent.map((s) => s.text)).toEqual([newTarget('Ben K'), 'next']);
});

it("a failed send's log holds no Target name and no bot token", async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const refused = photoApi((method) => (method === 'sendPhoto' ? { ok: false, error_code: 400, description: 'Bad Request: wrong file identifier' } : SERVER_ERROR));
  const { photos } = memoryPhotos({ e2: { photoAt: 1, photoFileId: 'ben' } });
  createSendQueue(refused.api, async () => {}, undefined, undefined, photoSender(photos)).send([BEN]);
  await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(2)); // the photo, then its text
  const offline = new Api('123:test', { fetch: (async (url: unknown) => Promise.reject(new Error(`request to ${url} failed`))) as never });
  createSendQueue(offline, async () => {}).send([targetFor1(1)]);
  await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(3));
  const logged = inspect(log.mock.calls, { depth: 10 });
  expect(logged).toContain('500: Internal Server Error');
  expect(logged).not.toMatch(/Ben K|123:test|api\.telegram/);
  log.mockRestore();
});

it('a stall in the targetsHeld check releases no burst: the sends still start 40 ms apart', async () => {
  vi.useFakeTimers();
  const { api, started } = slowApi(200);
  const t0 = Date.now();
  const stalled = async () => (await new Promise((resolve) => setTimeout(resolve, t0 + 2_000 - Date.now())), false); // every check ends at 2 s
  const queue = createSendQueue(api, async () => {}, stalled);
  queue.send(Array.from({ length: 30 }, (_, i) => ({ ...plain(i + 1, 'Target'), targetRotation: 1 })));
  await vi.advanceTimersByTimeAsync(10_000);
  expect(started).toHaveLength(30);
  expect(started[0].at - t0).toBe(2_000);
  for (let i = 1; i < started.length; i++) expect(started[i].at - started[i - 1].at).toBeGreaterThanOrEqual(40);
});

it('a 429 during a stalled check holds the checked messages too, and each is checked again after it', async () => {
  vi.useFakeTimers();
  const tooMany = { ok: false, error_code: 429, description: 'Too Many Requests: retry after 5', parameters: { retry_after: 5 } };
  const { api, started } = slowApi(1_000, (_chatId, nth) => (nth === 1 ? tooMany : undefined));
  const t0 = Date.now();
  const held = async (m: Outbound) => {
    if (Date.now() < t0 + 2_000) return await new Promise((resolve) => setTimeout(resolve, t0 + 2_000 - Date.now())), false;
    return m.playerId === '3'; // a Pause, say, that came during the hold
  };
  const queue = createSendQueue(api, async () => {}, held);
  queue.send([plain(1, 'notice'), ...[2, 3, 4].map((id) => ({ ...plain(id, 'Target'), targetRotation: 1 }))]);
  await vi.advanceTimersByTimeAsync(5_900);
  expect(started).toHaveLength(1); // the 429 came back at 1 s, so the hold ends at 6 s
  await vi.advanceTimersByTimeAsync(5_000);
  expect(started.slice(1).map((s) => s.chatId).sort()).toEqual([1, 2, 4]);
  for (let i = 1; i < started.length; i++) expect(started[i].at - started[i - 1].at).toBeGreaterThanOrEqual(40);
});

it('a shorter 429 after a longer one does not end the hold early', async () => {
  vi.useFakeTimers();
  const tooMany = (retry_after: number) => ({ ok: false, error_code: 429, description: 'Too Many Requests', parameters: { retry_after } });
  const { api, started } = slowApi((nth) => (nth === 1 ? 90 : 60), (_chatId, nth) => [tooMany(5), tooMany(1)][nth - 1]); // back at 90 and 100 ms, before the queue looks again at 120
  createSendQueue(api, async () => {}).send([1, 2, 3, 4].map((id) => plain(id, 'a')));
  await vi.advanceTimersByTimeAsync(5_000);
  expect(started).toHaveLength(3);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(started).toHaveLength(6);
});

it('a code answered with a 429 after a newer one was queued is not sent again', async () => {
  vi.useFakeTimers();
  const tooMany = { ok: false, error_code: 429, description: 'Too Many Requests', parameters: { retry_after: 1 } };
  const { api, started } = slowApi(200, (_chatId, nth) => (nth === 1 ? tooMany : undefined));
  const queue = createSendQueue(api, async () => {});
  queue.send([codeFor(1, 'old')]);
  await vi.advanceTimersByTimeAsync(100);
  queue.send([codeFor(1, 'new')]);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(started.map((s) => s.text)).toEqual(['old', 'new']);
});
