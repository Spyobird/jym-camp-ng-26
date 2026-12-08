import { expect, it } from 'vitest';
import { Firestore } from '@google-cloud/firestore';
import { roundStore } from './rounds.ts';
import type { Outbound } from '../bot/sendQueue.ts';
import { startDeathmatch } from '../engine/round.ts';
import { showMyCode } from '../engine/code.ts';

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
