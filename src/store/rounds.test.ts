import { expect, it } from 'vitest';
import { Firestore } from '@google-cloud/firestore';
import { roundStore } from './rounds.ts';
import type { Outbound } from '../bot/sendQueue.ts';
import { startDeathmatch } from '../engine/round.ts';
import { showMyCode } from '../engine/code.ts';
import { recordDeath } from '../engine/death.ts';
import { scan } from '../engine/scan.ts';
import { enterDeath } from '../engine/hqEntry.ts';
import { confirmResult, enterWrapUp } from '../engine/wrapUp.ts';
import { removePlayer } from '../engine/roster.ts';
import { revive } from '../engine/corrections.ts';
import { startBattleRoyale } from '../engine/battleRoyale.ts';

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('two GMs pressing Start at once start exactly one Round; the second is refused with the current state', async () => {
  const db = new Firestore({ projectId: `test-${Date.now()}` });
  for (const id of ['1', '2', '3']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true, joinState: 'joined' });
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
  const db = new Firestore({ projectId: `test-${Date.now()}` });
  for (const id of ['1', '2', '3']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true, joinState: 'joined' });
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
  const db = new Firestore({ projectId: `test-${Date.now()}` });
  for (const id of ['1', '2', '3']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true, joinState: 'joined' });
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
  const db = new Firestore({ projectId: `test-${Date.now()}` });
  for (const id of ['1', '2', '3']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true, joinState: 'joined' });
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
  const db = new Firestore({ projectId: `test-${Date.now()}` });
  for (const id of ['1', '2', '3']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true, joinState: 'joined' });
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
  const db = new Firestore({ projectId: `test-${Date.now()}` });
  for (const id of ['1', '2', '3', '4']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true, joinState: 'joined' });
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
  expect((await db.doc(`players/${owner}`).get()).data()).toMatchObject({ onRoster: false, joinState: 'removed' });
});

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('two GMs pressing Revive on the same player at once give one Revive and one count change', async () => {
  const db = new Firestore({ projectId: `test-${Date.now()}` });
  for (const id of ['1', '2', '3']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true, joinState: 'joined' });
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
  const db = new Firestore({ projectId: `test-${Date.now()}` });
  for (const id of ['1', '2', '3']) await db.doc(`players/${id}`).set({ chatId: Number(id), name: `P${id}`, onRoster: true, joinState: 'joined' });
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
  expect(game.config?.lastSettings).toEqual({ Deathmatch: { timeLimitMinutes: 45 }, 'Battle Royale': settings });
});
