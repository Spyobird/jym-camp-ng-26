import { afterEach, expect, it, vi } from 'vitest';
import { Firestore, Transaction } from '@google-cloud/firestore';
import { roundStore, targetsHeld } from './rounds.ts';
import type { Outbound } from '../bot/sendQueue.ts';
import { rotationStep, startDeathmatch } from '../engine/round.ts';
import type { Outcome } from '../engine/round.ts';
import { showMyCode } from '../engine/code.ts';
import { recordDeath } from '../engine/death.ts';
import { scan } from '../engine/scan.ts';
import { enterDeath } from '../engine/hqEntry.ts';
import { confirmResult, enterWrapUp } from '../engine/wrapUp.ts';
import { removePlayer } from '../engine/roster.ts';
import { bonusKill, revive } from '../engine/corrections.ts';
import { pause } from '../engine/pause.ts';
import { targetOf } from '../engine/ring.ts';
import { startBattleRoyale } from '../engine/battleRoyale.ts';

afterEach(() => (vi.useRealTimers(), vi.restoreAllMocks()));

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('two GMs pressing Start at once start exactly one Round; the second is refused with the current state', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  for (const id of ['1', '2', '3']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true });
  const sent: Outbound[] = [];
  const rounds = roundStore(db, (messages) => sent.push(...messages));
  const start = () => rounds.runCommand((game) => startDeathmatch(game, { timeLimitMinutes: 45 }, Date.now(), Math.random));

  const outcomes = await Promise.all([start(), start()]);
  expect(outcomes.filter((o) => 'refusal' in o)).toEqual([{ refusal: 'A Round is already running (In play). Start is refused until its result is confirmed.' }]);
  expect((await db.collection('rounds').get()).size).toBe(1);
  expect(sent).toHaveLength(3);
  const game = await rounds.current();
  expect(game.round?.state).toBe('In play');
  expect(Object.values(game.participants).map((p) => p.state)).toEqual(['alive', 'alive', 'alive']);
});

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('Show my code stores the mint-time Hitman, Round and mintedAt; a second tap cancels the first code', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  for (const id of ['1', '2', '3']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true });
  const sent: Outbound[] = [];
  const rounds = roundStore(db, (messages) => sent.push(...messages));
  const start = await rounds.runCommand((game) => startDeathmatch(game, { timeLimitMinutes: 45 }, Date.now(), Math.random));
  if ('refusal' in start) throw new Error(start.refusal);
  const ring = start.round!.ring!;
  const tap = (token: string, now: number) => rounds.runCommand((game) => showMyCode(game, ring[1], token, now, 'night_game_bot'));

  await tap('A'.repeat(22), 1000);
  await tap('B'.repeat(22), 2000);
  const codes = (await db.collection('codes').where('owner', '==', ring[1]).get()).docs.map((d) => d.data());
  expect(codes).toEqual([
    { token: 'A'.repeat(22), owner: ring[1], hitman: ring[0], round: start.roundId, mintedAt: 1000, state: 'cancelled' },
    { token: 'B'.repeat(22), owner: ring[1], hitman: ring[0], round: start.roundId, mintedAt: 2000, state: 'live' },
  ]);
});

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('two GMs pressing Confirm result at once give one result and one set of messages; the next Start gives everyone zero Kills', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  for (const id of ['1', '2', '3']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true });
  const sent: Outbound[] = [];
  const rounds = roundStore(db, (messages) => sent.push(...messages));
  const start = () => rounds.runCommand((game) => startDeathmatch(game, { timeLimitMinutes: 45 }, Date.now(), Math.random));
  const first = await start();
  if ('refusal' in first) throw new Error(first.refusal);
  await db.doc(`rounds/${first.roundId}/participants/1`).update({ kills: 3 });
  await rounds.runCommand((game) => enterWrapUp(game, 'end Round now', Date.now()));
  sent.length = 0;

  const outcomes = await Promise.all([rounds.runCommand(confirmResult), rounds.runCommand(confirmResult)]);
  expect(outcomes.filter((o) => 'refusal' in o)).toEqual([{ refusal: 'Not offered: the Round is No Round.' }]);
  expect(sent).toHaveLength(3);
  expect((await db.doc(`rounds/${first.roundId}`).get()).data()).toMatchObject({ state: 'Ended', result: [{ playerId: '1', kills: 3, position: 1 }, {}, {}] });
  expect((await db.doc('config/current').get()).data()).toMatchObject({ currentRoundId: null, lastRoundId: first.roundId });

  await new Promise((resolve) => setTimeout(resolve, 5)); // a distinct Round id (the Start time)
  const second = await start();
  if ('refusal' in second) throw new Error(second.refusal);
  expect(Object.values((await rounds.current()).participants).map((p) => p.kills)).toEqual([0, 0, 0]);
});

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('a scan and an HQ-style recordDeath of the same player at once record one death and one Kill', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  for (const id of ['1', '2', '3']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true });
  const rounds = roundStore(db, () => {});
  const start = await rounds.runCommand((game) => startDeathmatch(game, { timeLimitMinutes: 45 }, Date.now(), Math.random));
  if ('refusal' in start) throw new Error(start.refusal);
  const [hitman, owner] = start.round!.ring!;
  const token = 'A'.repeat(22);
  await rounds.runCommand((game) => showMyCode(game, owner, token, Date.now(), 'night_game_bot'));

  const now = Date.now();
  const hq = rounds.runCommand((game) => {
    const recorded = recordDeath(game, { playerId: owner, pullerId: hitman, source: 'HQ', at: now });
    if ('refusal' in recorded) return recorded;
    const { kills: _k, hitmanId: _h, inheritedTargetId: _t, ...outcome } = recorded;
    return outcome;
  });
  const scanned = rounds.runCommand((game) => scan(game, { scannerId: hitman, scannerChatId: Number(hitman), tapAt: now, now }), token);
  await Promise.all([hq, scanned]);

  const game = await rounds.current();
  expect(Object.values(game.deaths!)).toHaveLength(1);
  expect(game.participants[hitman].kills).toBe(1);
  expect(game.participants[owner].state).toBe('dead');
});

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('two GMs entering the same death at once record one death and one Kill; the second is shown the first record', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  for (const id of ['1', '2', '3']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true });
  const rounds = roundStore(db, () => {});
  const start = await rounds.runCommand((game) => startDeathmatch(game, { timeLimitMinutes: 45 }, Date.now(), Math.random));
  if ('refusal' in start) throw new Error(start.refusal);
  const [hitman, dead] = start.round!.ring!;
  const enter = (at: number) => rounds.runCommand((game) => enterDeath(game, { playerId: dead, pullerId: hitman, at }));

  const outcomes = await Promise.all([enter(1000), enter(2000)]);
  expect(outcomes.filter((o) => 'refusal' in o)).toEqual([{ refusal: 'Already dead', existing: expect.objectContaining({ playerId: dead, pullerId: hitman, source: 'HQ' }) }]);
  const game = await rounds.current();
  expect(Object.values(game.deaths!)).toHaveLength(1);
  expect(game.participants[hitman].kills).toBe(1);
});

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('a Remove and a scan of the same player at once repair the ring once', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  for (const id of ['1', '2', '3', '4']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true });
  const rounds = roundStore(db, () => {});
  const start = await rounds.runCommand((game) => startDeathmatch(game, { timeLimitMinutes: 45 }, Date.now(), Math.random));
  if ('refusal' in start) throw new Error(start.refusal);
  const [hitman, owner, next, last] = start.round!.ring!;
  const token = 'A'.repeat(22);
  await rounds.runCommand((game) => showMyCode(game, owner, token, Date.now(), 'night_game_bot'));

  const now = Date.now();
  await Promise.all([
    rounds.runCommand((game) => removePlayer(game, owner, Date.now())),
    rounds.runCommand((game) => scan(game, { scannerId: hitman, scannerChatId: Number(hitman), tapAt: now, now }), token),
  ]);

  const game = await rounds.current();
  expect(game.round!.ring).toEqual([hitman, next, last]);
  expect(game.participants[owner].state).toBe('removed');
  expect((await db.doc(`players/${owner}`).get()).data()).toMatchObject({ onRoster: false, entryId: null });
});

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('two GMs pressing Revive on the same player at once give one Revive and one count change', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  for (const id of ['1', '2', '3']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true });
  const sent: Outbound[] = [];
  const rounds = roundStore(db, (messages) => sent.push(...messages));
  const start = await rounds.runCommand((game) => startDeathmatch(game, { timeLimitMinutes: 45 }, Date.now(), Math.random));
  if ('refusal' in start) throw new Error(start.refusal);
  const [hitman, dead] = start.round!.ring!;
  await rounds.runCommand((game) => enterDeath(game, { playerId: dead, pullerId: hitman, at: Date.now() }));
  sent.length = 0;

  const outcomes = await Promise.all([rounds.runCommand((game) => revive(game, dead)), rounds.runCommand((game) => revive(game, dead))]);
  expect(outcomes.filter((o) => 'refusal' in o)).toEqual([{ refusal: `Not dead: P${dead} is waiting.` }]);
  expect(sent).toHaveLength(1);
  const game = await rounds.current();
  expect(Object.values(game.deaths!)).toHaveLength(0);
  expect(game.participants[hitman].kills).toBe(0);
  expect(game.participants[dead]).toMatchObject({ state: 'waiting', returnedAt: null });
});

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('a Deathmatch Round confirmed, then a Battle Royale Round started: the Roster carries over and every Kill count starts at zero', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  for (const id of ['1', '2', '3']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true });
  const rounds = roundStore(db, () => {});
  const first = await rounds.runCommand((game) => startDeathmatch(game, { timeLimitMinutes: 45 }, Date.now(), Math.random));
  if ('refusal' in first) throw new Error(first.refusal);
  await db.doc(`rounds/${first.roundId}/participants/1`).update({ kills: 3 });
  await rounds.runCommand((game) => enterWrapUp(game, 'end Round now', Date.now()));
  await rounds.runCommand(confirmResult);

  await new Promise((resolve) => setTimeout(resolve, 5)); // a distinct Round id (the Start time)
  const settings = { zones: [{ name: 'Field', closesOnRotation: 3 }, { name: 'Hall', closesOnRotation: 5 }], arenaTriggerCount: 2, arenaName: 'Court' };
  const second = await rounds.runCommand((game) => startBattleRoyale(game, settings, Date.now(), Math.random));
  if ('refusal' in second) throw new Error(second.refusal);
  const game = await rounds.current();
  expect(game.round).toMatchObject({ mode: 'Battle Royale', state: 'In play', settings });
  expect(Object.keys(game.participants).sort()).toEqual(['1', '2', '3']);
  expect(Object.values(game.participants).map((p) => [p.state, p.kills])).toEqual([['alive', 0], ['alive', 0], ['alive', 0]]);
  expect(game.config?.lastSettings).toEqual({ Deathmatch: { timeLimitMinutes: 45, rotationMinutes: 5 }, 'Battle Royale': { ...settings, rotationMinutes: 5 } });
});

// A db whose transactions settle when the test says; each entry of open settles one, in the order they began.
function gatedDb() {
  const open: PromiseWithResolvers<Outcome>[] = [];
  const db = { runTransaction: () => (open.push(Promise.withResolvers<Outcome>()), open.at(-1)!.promise) } as unknown as Firestore;
  return { open, rounds: roundStore(db, () => {}) };
}

it('commands run one after another, also after one that fails', async () => {
  vi.useFakeTimers();
  const { open, rounds } = gatedDb();
  const outcomes = [1, 2, 3].map(() => rounds.runCommand(() => ({ refusal: '' })));
  outcomes[0].catch(() => {});
  await vi.advanceTimersByTimeAsync(1_000);
  expect(open).toHaveLength(1);
  open[0].reject(new Error('14 UNAVAILABLE'));
  await expect(outcomes[0]).rejects.toThrow('14 UNAVAILABLE');
  await vi.advanceTimersByTimeAsync(0);
  expect(open).toHaveLength(2);
  open[1].resolve({ refusal: 'two' });
  expect(await outcomes[1]).toEqual({ refusal: 'two' });
  await vi.advanceTimersByTimeAsync(0);
  expect(open).toHaveLength(3);
});

it('commands that hang hold the rest for 10 s in all, not 10 s each', async () => {
  vi.useFakeTimers();
  const { open, rounds } = gatedDb();
  for (let i = 0; i < 5; i++) void rounds.runCommand(() => ({ refusal: '' }));
  await vi.advanceTimersByTimeAsync(9_900);
  expect(open).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(200);
  expect(open).toHaveLength(5);
});

// A started Deathmatch of three on the emulator, and a way to lose the reply of the next commit.
async function startedRound() {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  for (const id of ['1', '2', '3']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true });
  const sent: Outbound[] = [];
  const rounds = roundStore(db, (messages) => sent.push(...messages));
  const start = await rounds.runCommand((game) => startDeathmatch(game, { timeLimitMinutes: 45 }, Date.now(), Math.random));
  if ('refusal' in start) throw new Error(start.refusal);
  sent.length = 0;
  // during: what happens between the commit and the retry.
  const loseCommitReply = (during: () => unknown = () => {}) => {
    const proto = Transaction.prototype as unknown as { commit(): Promise<void> };
    const commit = proto.commit;
    vi.spyOn(proto, 'commit').mockImplementationOnce(async function (this: unknown) {
      await commit.call(this as never);
      await during();
      throw Object.assign(new Error('14 UNAVAILABLE: the reply was lost'), { code: 14 });
    });
  };
  return { db, sent, rounds, roundId: start.roundId, ring: start.round!.ring!, loseCommitReply };
}

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('20 commands at once each run once, with no conflict', async () => {
  const { rounds } = await startedRound();
  const command = vi.fn((game: Parameters<typeof bonusKill>[0]) => bonusKill(game, '1', 1));
  await Promise.all(Array.from({ length: 20 }, () => rounds.runCommand(command)));
  expect(command).toHaveBeenCalledTimes(20);
  expect((await rounds.current()).participants['1'].kills).toBe(20);
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("a commit whose reply is lost is not run again: the first attempt's outcome stands and its messages go once", async () => {
  const { sent, rounds, ring, loseCommitReply } = await startedRound();
  loseCommitReply();
  expect(await rounds.runCommand((game) => bonusKill(game, '1', 1))).not.toHaveProperty('refusal');
  expect((await rounds.current()).participants['1'].kills).toBe(1);
  expect(sent.map((m) => m.playerId)).toEqual(['1']);

  sent.length = 0;
  const token = 'A'.repeat(22);
  await rounds.runCommand((game) => showMyCode(game, ring[1], token, Date.now(), 'night_game_bot'));
  sent.length = 0;
  loseCommitReply();
  const now = Date.now();
  expect(await rounds.runCommand((game) => scan(game, { scannerId: ring[0], scannerChatId: Number(ring[0]), tapAt: now, now }), token)).not.toHaveProperty('refusal');
  expect(sent.filter((m) => m.playerId === ring[0]).map((m) => m.text)).toEqual([expect.stringContaining('is down'), expect.stringContaining('New Target')]);

  sent.length = 0;
  loseCommitReply();
  expect(await rounds.runCommand((game) => rotationStep(game, 1, Math.random))).not.toHaveProperty('refusal');
  const { round } = await rounds.current();
  expect(round!.currentRotation).toBe(1);
  expect(sent.map((m) => [m.playerId, m.text.split('\n').at(-1)]).sort()).toEqual(round!.ring.map((id) => [id, `P${targetOf(round!.ring, id)}`]).sort());
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('targetsHeld: false in play, true for an older Rotation after a tick, true for any in a Pause', async () => {
  const { db, rounds, roundId } = await startedRound();
  const target = (targetRotation: number): Outbound => ({ playerId: '1', roundId, chatId: 1, text: 't', targetRotation });
  expect(await targetsHeld(db, target(0))).toBe(false);
  await rounds.runCommand((game) => rotationStep(game, 1, Math.random));
  expect(await targetsHeld(db, target(0))).toBe(true);
  expect(await targetsHeld(db, target(1))).toBe(false);
  await rounds.runCommand((game) => pause(game, Date.now()));
  expect(await targetsHeld(db, target(1))).toBe(true);
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("outcome writes merge into the stored documents: a scan, a refused scan's messages, then a Remove", async () => {
  const { db, sent, rounds, roundId, ring } = await startedRound();
  const [hitman, owner, last] = ring;
  await db.doc(`players/${last}`).update({ entryId: 'e1', telegramName: 'Kept' });
  await db.doc('namelist/e1').set({ name: `P${last}`, claimedBy: last, photoAt: 5 });
  const round = async () => (await db.doc(`rounds/${roundId}`).get()).data()!;
  const participant = async (id: string) => (await db.doc(`rounds/${roundId}/participants/${id}`).get()).data()!;
  const before = await round();
  const token = 'A'.repeat(22);
  await rounds.runCommand((game) => showMyCode(game, owner, token, Date.now(), 'night_game_bot'));
  const now = Date.now();
  const tap = () => rounds.runCommand((game) => scan(game, { scannerId: hitman, scannerChatId: Number(hitman), tapAt: now, now }), token);
  await tap();
  expect(await round()).toEqual({ ...before, ring: [hitman, last] });
  expect(await participant(hitman)).toMatchObject({ state: 'alive', kills: 1, recentHitmen: [{ hitmanId: last, rotation: 0 }] });
  expect(await participant(owner)).toMatchObject({ state: 'dead', kills: 0, recentHitmen: [{ hitmanId: hitman, rotation: 0 }] });
  expect((await db.collection(`rounds/${roundId}/deaths`).get()).docs.map((d) => d.data())).toMatchObject([{ playerId: owner, pullerId: hitman, source: 'scan' }]);
  expect((await db.doc(`codes/${token}`).get()).data()).toMatchObject({ owner, hitman, state: 'used' });

  sent.length = 0;
  expect(await tap()).toHaveProperty('refusal');
  expect(sent.map((m) => m.playerId)).toContain(hitman);

  await rounds.runCommand((game) => removePlayer(game, last, Date.now()));
  expect(await round()).toEqual({ ...before, ring: [hitman] });
  expect(await participant(last)).toMatchObject({ state: 'removed', kills: 0, recentHitmen: expect.any(Array) });
  expect((await db.doc(`players/${last}`).get()).data()).toEqual({ chatId: Number(last), name: `P${last}`, onRoster: false, entryId: null, telegramName: 'Kept' });
  expect((await db.doc('namelist/e1').get()).data()).toEqual({ name: `P${last}`, claimedBy: null, portalKey: null, photoAt: 5 });
});

// The hung commit is let past after 10 s of real time, so the emulator's client keeps its own timers.
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('a commit whose reply is held back while a Bonus Kill is let past it is not run again', async () => {
  const { sent, rounds, loseCommitReply } = await startedRound();
  loseCommitReply(() => rounds.runCommand((game) => bonusKill(game, '2', 1)));
  await rounds.runCommand((game) => bonusKill(game, '1', 1));
  const { participants } = await rounds.current();
  expect([participants['1'].kills, participants['2'].kills]).toEqual([1, 1]);
  expect(sent.map((m) => m.playerId).sort()).toEqual(['1', '2']);
}, 40_000);

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('a scan whose commit reply is lost while another instance commits still tells both players, once', async () => {
  const { db, sent, rounds, ring, loseCommitReply } = await startedRound();
  const [hitman, owner, last] = ring;
  const other = roundStore(db, () => {});
  const token = 'A'.repeat(22);
  await rounds.runCommand((game) => showMyCode(game, owner, token, Date.now(), 'night_game_bot'));
  sent.length = 0;
  loseCommitReply(async () => {
    for (let i = 0; i < 3; i++) await other.runCommand((game) => bonusKill(game, last, 1));
  });
  const now = Date.now();
  expect(await rounds.runCommand((game) => scan(game, { scannerId: hitman, scannerChatId: Number(hitman), tapAt: now, now }), token)).not.toHaveProperty('refusal');
  expect(sent.map((m) => m.playerId).sort()).toEqual([hitman, hitman, owner].sort()); // the Kill and the new Target, the death
  const { participants } = await rounds.current();
  expect([participants[hitman].kills, participants[last].kills]).toEqual([1, 3]);
});

it('the outcome is that of the attempt that committed, the first or the second; config/current keeps the last 50 IDs', async () => {
  for (const landed of [1, 2]) {
    const old = Array.from({ length: 50 }, (_, i) => `old${i}`);
    let config: Record<string, unknown> = { commandIds: old };
    const attempt = async (run: (t: unknown) => Promise<Outcome>) => {
      let written = config;
      const t = {
        get: async (ref: string | { collection: string }) => (typeof ref === 'string' ? { data: () => config } : { docs: [] }),
        set: (_ref: string, data: object) => (written = { ...config, ...data }),
      };
      return { outcome: await run(t), written };
    };
    const db = {
      doc: (path: string) => path,
      collection: (collection: string) => ({ collection }),
      // Two attempts on the same state, one of which then turns out to have committed, and the retry that finds it.
      runTransaction: async (run: (t: unknown) => Promise<Outcome>) => {
        const attempts = [await attempt(run), await attempt(run)];
        config = attempts[landed - 1].written;
        return (await attempt(run)).outcome;
      },
    } as unknown as Firestore;
    let ran = 0;
    const sent: Outbound[] = [];
    await roundStore(db, (m) => sent.push(...m)).runCommand(() => ({ roundId: 'r1', messages: [{ playerId: '1', roundId: 'r1', chatId: 1, text: `attempt ${++ran}` }] }));
    expect(sent.map((m) => m.text)).toEqual([`attempt ${landed}`]);
    expect(config.commandIds).toEqual([...old.slice(1), expect.any(String)]);
  }
});
