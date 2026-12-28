import { afterEach, expect, it, vi } from 'vitest';
import { Firestore } from '@google-cloud/firestore';
import { driverPass, startDriver } from './driver.ts';
import { ROTATION_MS } from './engine/clock.ts';
import type { Game, Round } from './engine/round.ts';
import type { Outbound } from './bot/sendQueue.ts';
import { wrapUp } from './bot/messages.ts';
import type { Rounds } from './store/rounds.ts';
import { roundStore } from './store/rounds.ts';

afterEach(() => vi.useRealTimers());

const NOW = Date.UTC(2026, 11, 8, 19, 0);
const ids = ['1', '2', '3', '4'];

// In-memory stand-in for the Round store: commands see the committed Game, outcomes merge into it.
function memoryStore(round: Partial<Round>) {
  const game: Game = {
    config: { currentRoundId: 'r' },
    round: { mode: 'Deathmatch', state: 'In play', anchorAt: NOW, anchorRotation: 0, currentRotation: 0, endsAt: NOW + 45 * 60_000, ring: ids, ...round } as Round,
    participants: Object.fromEntries(ids.map((id) => [id, { state: 'alive' as const, kills: 0, recentHitmen: [] }])),
    roster: ids.map((id) => ({ id, name: `P${id}`, chatId: Number(id) })),
  };
  const sent: Outbound[] = [];
  const rounds: Rounds = {
    current: async () => game,
    runCommand: async (command) => {
      const outcome = command(game);
      if ('refusal' in outcome) return outcome;
      Object.assign(game.round!, outcome.round);
      for (const [id, p] of Object.entries(outcome.participants ?? {})) Object.assign(game.participants[id], p);
      sent.push(...outcome.messages);
      return outcome;
    },
  };
  return { game, sent, rounds, pass: (now: number, read = () => game.round) => driverPass(read, rounds, now, Math.random) };
}

it('a collapsed step (three Rotations missed) sends one message per player, numbered dueIndex(now)', async () => {
  const store = memoryStore({ currentRotation: 1 });
  await store.pass(NOW + 4 * ROTATION_MS + 30_000);
  expect(store.sent.map((m) => m.playerId).sort()).toEqual(ids);
  expect(store.sent.every((m) => m.targetRotation === 4)).toBe(true);
  expect(store.game.round!.currentRotation).toBe(4);
});

it('does not run the step in Paused, Final arena, Wrap-up or Ended', async () => {
  for (const state of ['Paused', 'Final arena', 'Wrap-up', 'Ended'] as const) {
    const store = memoryStore({ state } as Partial<Round>);
    await store.pass(NOW + 2 * ROTATION_MS);
    expect(store.sent).toEqual([]);
    expect(store.game.round!.currentRotation).toBe(0);
  }
});

it('a stale pre-check read (before a Resume) fires the Rotation due on the stored grid, not on the stale one', async () => {
  const store = memoryStore({ anchorAt: NOW + 20 * 60_000, anchorRotation: 3, currentRotation: 3, endsAt: NOW + 60 * 60_000 });
  const stale = { ...store.game.round!, anchorAt: NOW, anchorRotation: 0, currentRotation: 2 }; // its grid says Rotation 5
  await store.pass(NOW + 25 * 60_000, () => stale);
  expect(store.sent.map((m) => m.targetRotation)).toEqual([4, 4, 4, 4]);
  expect(store.game.round!.currentRotation).toBe(4);
});

it('fires no tick at or after the Deathmatch endsAt', async () => {
  const store = memoryStore({ endsAt: NOW + 2 * ROTATION_MS, currentRotation: 1 });
  await store.pass(NOW + 2 * ROTATION_MS);
  expect(store.sent.filter((m) => m.targetRotation !== undefined)).toEqual([]); // only the Wrap-up message
});

it('two drivers running the same due step at once commit it once and send one message per player', async () => {
  const store = memoryStore({});
  await Promise.all([store.pass(NOW + ROTATION_MS), store.pass(NOW + ROTATION_MS)]);
  expect(store.sent.map((m) => m.playerId).sort()).toEqual(ids);
});

it('after a stop mid-Round and a restart past a Rotation boundary, ticks fire on the original grid', async () => {
  const store = memoryStore({});
  await store.pass(NOW + 60_000); // first process, mid-Rotation 0: nothing due
  expect(store.sent).toEqual([]);
  // A new process holds nothing in memory; it reads the same stored Round.
  await store.pass(NOW + ROTATION_MS + 7_000);
  expect(store.game.round!.currentRotation).toBe(1);
  await store.pass(NOW + 2 * ROTATION_MS - 1);
  expect(store.game.round!.currentRotation).toBe(1);
  await store.pass(NOW + 2 * ROTATION_MS);
  expect(store.game.round).toMatchObject({ currentRotation: 2, anchorAt: NOW, anchorRotation: 0 });
});

it('with a 45-minute limit no Rotation fires at endsAt: the Round enters Wrap-up there, and everyone gets the Wrap-up message', async () => {
  const store = memoryStore({ currentRotation: 8 });
  await store.pass(NOW + 45 * 60_000 - 1);
  expect(store.sent).toEqual([]);
  await store.pass(NOW + 45 * 60_000); // Rotation 9's time
  expect(store.game.round).toMatchObject({ state: 'Wrap-up', wrapUpReason: 'time limit', currentRotation: 8 });
  expect(store.sent.map((m) => [m.playerId, m.text, m.targetRotation])).toEqual(ids.map((id) => [id, wrapUp(), undefined]));
  await store.pass(NOW + 50 * 60_000);
  expect(store.sent).toHaveLength(4);
});

it('a limit off the grid enters Wrap-up mid-Rotation', async () => {
  const store = memoryStore({ currentRotation: 8, endsAt: NOW + 42 * 60_000 });
  await store.pass(NOW + 42 * 60_000);
  expect(store.game.round).toMatchObject({ state: 'Wrap-up', currentRotation: 8 });
});

it('at boot with endsAt in the past, the Round enters Wrap-up and no collapsed tick fires', async () => {
  const store = memoryStore({ currentRotation: 3 });
  await store.pass(NOW + 2 * 60 * 60_000);
  expect(store.game.round).toMatchObject({ state: 'Wrap-up', wrapUpReason: 'time limit', currentRotation: 3 });
  expect(store.sent.every((m) => m.text === wrapUp())).toBe(true);
});

it('two drivers past endsAt at once enter Wrap-up once', async () => {
  const store = memoryStore({});
  await Promise.all([store.pass(NOW + 45 * 60_000), store.pass(NOW + 45 * 60_000)]);
  expect(store.sent).toHaveLength(4);
});

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/driver.test.ts
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('Firestore: two drivers running the same due step at once commit it once and send one message per player', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  const { game } = memoryStore({});
  for (const p of game.roster) await db.doc(`players/${p.id}`).set({ chatId: p.chatId, name: p.name, onRoster: true });
  await db.doc('config/current').set(game.config!);
  await db.doc('rounds/r').set(game.round!);
  for (const [id, p] of Object.entries(game.participants)) await db.doc(`rounds/r/participants/${id}`).set(p);
  const sent: Outbound[] = [];
  const instance = () => roundStore(db, (messages) => sent.push(...messages)); // one store runs its commands in turn, so two
  const rounds = instance();
  const pass = (rounds: Rounds) => driverPass(async () => (await rounds.current()).round, rounds, NOW + ROTATION_MS, Math.random);

  await Promise.all([pass(rounds), pass(instance())]);
  expect(sent.map((m) => m.playerId).sort()).toEqual(ids);
  expect((await rounds.current()).round!.currentRotation).toBe(1);
});

it('startDriver goes on after a failed command: the next pass fires the Rotation', async () => {
  vi.useFakeTimers({ now: NOW + ROTATION_MS });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const store = memoryStore({});
  const run = store.rounds.runCommand;
  const runCommand = vi.fn(run).mockRejectedValueOnce(new Error('14 UNAVAILABLE'));
  const timer = startDriver(() => store.game.round, { ...store.rounds, runCommand }, () => {});
  await vi.advanceTimersByTimeAsync(500);
  expect(runCommand).toHaveBeenCalledTimes(1);
  expect(store.game.round!.currentRotation).toBe(0);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(store.game.round!.currentRotation).toBe(1);
  expect(store.sent).toHaveLength(4);
  clearInterval(timer);
  log.mockRestore();
});

it('re-sends Targets about 10 s after the cached Round shows a new Rotation, once for each', async () => {
  vi.useFakeTimers({ now: NOW });
  const store = memoryStore({});
  const resend = vi.fn();
  const timer = startDriver(() => store.game.round, store.rounds, resend);
  await vi.advanceTimersByTimeAsync(60_000);
  resend.mockClear(); // the boot's
  store.game.round!.currentRotation = 1; // applied by another instance
  await vi.advanceTimersByTimeAsync(9_900);
  expect(resend).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1_200);
  expect(resend).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(resend).toHaveBeenCalledTimes(1);
  clearInterval(timer);
});
