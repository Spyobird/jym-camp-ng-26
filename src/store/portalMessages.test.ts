import { expect, it, vi } from 'vitest';
import { Api } from 'grammy';
import { Firestore } from '@google-cloud/firestore';
import { createSendQueue } from '../bot/sendQueue.ts';
import type { Outbound } from '../bot/sendQueue.ts';
import { liveCache } from './live.ts';
import { addMessages, portalMessageStore, splitSend } from './portalMessages.ts';

const to = (playerId: string, chatId: number | null, text: string, extra: Partial<Outbound> = {}): Outbound => ({ playerId, roundId: 'r1', chatId, text, ...extra });
const MIXED = [
  to('1', 101, '🎯 New Target\nBen K', { targetRotation: 2, photoEntryId: 'e2' }),
  to('web-e2', null, 'one'),
  to('3', 103, 'to Cal', { showMyCode: true }),
  to('web-e2', null, 'two'),
  to('1', 101, 'to Ana'),
];

it('splitSend: Telegram gets its own messages, in order and unchanged; the Portal gets those with chatId null', () => {
  const telegram = vi.fn();
  const portal = vi.fn(async () => {});
  splitSend(telegram, portal)(MIXED);
  expect(telegram.mock.calls).toEqual([[[MIXED[0], MIXED[2], MIXED[4]]]]);
  expect(portal.mock.calls).toEqual([[[MIXED[1], MIXED[3]]]]);
});

it('a mixed outcome makes no Telegram call for the Portal player, and a Portal send that never settles holds nothing up', async () => {
  const api = new Api('123:test');
  const chats: number[] = [];
  api.config.use(async (_prev, _method, payload) => {
    chats.push((payload as { chat_id: number }).chat_id);
    return { ok: true, result: {} } as never;
  });
  const queue = createSendQueue(api, async () => {});
  splitSend((m) => queue.send(m), () => new Promise(() => {}))(MIXED);
  await vi.waitFor(() => expect(chats).toHaveLength(3));
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(chats).toEqual([101, 103, 101]);
});

it("addMessages keeps one call's order, puts a late arrival with an earlier at in its place, and drops the oldest over 20", () => {
  const m = (at: number, text: string) => ({ at, text });
  expect(addMessages([m(1, 'a')], [m(3, 'c'), m(3, 'b')])).toEqual([m(1, 'a'), m(3, 'c'), m(3, 'b')]);
  expect(addMessages([m(1, 'a'), m(3, 'c')], [m(2, 'late')])).toEqual([m(1, 'a'), m(2, 'late'), m(3, 'c')]);
  const twenty = Array.from({ length: 20 }, (_, i) => m(i, `${i}`));
  expect(addMessages(twenty, [m(20, '20')])).toEqual([...twenty.slice(1), m(20, '20')]);
});

it("a write that fails for one player is logged; send still resolves and the other player's messages are written", async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const written: Record<string, unknown> = {};
  const t = {
    get: async () => ({ data: () => undefined }),
    set: (path: string, data: unknown) => {
      if (path === 'portalMessages/web-e1') throw new Error('unavailable');
      written[path] = data;
    },
  };
  const db = { doc: (path: string) => path, runTransaction: async (run: (tx: typeof t) => Promise<void>) => run(t) } as unknown as Firestore;
  await portalMessageStore(db).send([to('web-e1', null, 'lost'), to('web-e2', null, 'one'), to('web-e2', null, 'two')]);
  const at = expect.any(Number);
  expect(written).toEqual({ 'portalMessages/web-e2': { messages: [{ at, text: 'one' }, { at, text: 'two' }] } });
  expect(log).toHaveBeenCalledExactlyOnceWith('Storing messages for player web-e1 failed:', expect.any(Error));
  log.mockRestore();
});

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('two sends at once for one player lose no message; a qr is not stored; the live cache holds the document', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  const cache = liveCache(db);
  const { send } = portalMessageStore(db);
  await Promise.all([
    send([to('web-e1', null, 'a1'), to('web-e1', null, 'code', { qr: 'https://t.me/night_game_bot?start=abc' }), to('web-e1', null, 'a2')]),
    send([to('web-e1', null, 'b1'), to('web-e1', null, 'b2')]),
  ]);
  const stored = (await db.doc('portalMessages/web-e1').get()).data() as { messages: { at: number; text: string }[] };
  const texts = stored.messages.map((m) => m.text);
  expect([...texts].sort()).toEqual(['a1', 'a2', 'b1', 'b2']);
  expect(texts.indexOf('a1')).toBeLessThan(texts.indexOf('a2'));
  expect(texts.indexOf('b1')).toBeLessThan(texts.indexOf('b2'));
  await vi.waitFor(() => expect(cache.state().portalMessages).toEqual({ 'web-e1': stored }));
});
