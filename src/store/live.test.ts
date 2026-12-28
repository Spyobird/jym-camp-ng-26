import { expect, it, vi } from 'vitest';
import { Firestore } from '@google-cloud/firestore';
import { liveCache } from './live.ts';
import { createApp } from '../web/app.ts';
import type { Namelist } from './namelist.ts';
import type { Photos } from './photos.ts';
import type { Players } from './players.ts';
import type { Rounds } from './rounds.ts';

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("a write to a participant's kills shows in /api/board within one listener update; /api/board reads nothing from Firestore", async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  const now = Date.now();
  await db.doc('players/1').set({ chatId: 1, name: 'Ana L', onRoster: true });
  await db.doc('rounds/r1').set({ mode: 'Deathmatch', state: 'In play', settings: { timeLimitMinutes: 45 }, startedAt: now, endsAt: now + 45 * 60_000, anchorAt: now, anchorRotation: 0, currentRotation: 0, ring: ['1'] });
  await db.doc('rounds/r1/participants/1').set({ state: 'alive', kills: 0, recentHitmen: [] });
  await db.doc('config/current').set({ currentRoundId: 'r1' });

  // The app gets no usable Firestore or Rounds: the board can only come from the cache.
  const app = createApp({ adminPasscode: 'x', db: {} as Firestore, namelist: {} as Namelist, players: {} as Players, photos: {} as Photos, rounds: {} as Rounds, cache: liveCache(db), botUsername: () => undefined, publicBaseUrl: undefined });
  const board = async () => (await app.request('/api/board')).json();
  await vi.waitFor(async () => expect((await board()).mode).toBe('Deathmatch'));

  const reads = [vi.spyOn(db, 'doc'), vi.spyOn(db, 'collection'), vi.spyOn(db, 'getAll'), vi.spyOn(db, 'runTransaction')];
  await db.doc('rounds/r1/participants/1').update({ kills: 1 });
  await vi.waitFor(async () => expect((await board()).topKills).toEqual([{ name: 'Ana L', kills: 1 }]));
  for (const read of reads) read.mockClear();
  for (let i = 0; i < 5; i++) await board();
  for (const read of reads) expect(read).not.toHaveBeenCalled();
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('follows currentRoundId to a second Round, and no longer hears the first', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  const cache = liveCache(db);
  const store = async (id: string, playerId: string) => {
    await db.doc(`rounds/${id}`).set({ mode: 'Deathmatch', state: 'In play', currentRotation: 0, ring: [playerId] });
    await db.doc(`rounds/${id}/participants/${playerId}`).set({ state: 'alive', kills: 0, recentHitmen: [] });
    await db.doc(`rounds/${id}/deaths/d-${id}`).set({ playerId, pullerId: null, source: 'HQ', recordedAt: 1, rotation: 0 });
    await db.doc('config/current').set({ currentRoundId: id });
    await vi.waitFor(() => {
      const { roundId, round, participants, deaths } = cache.state();
      expect([roundId, round?.ring, Object.keys(participants), Object.keys(deaths)]).toEqual([id, [playerId], [playerId], [`d-${id}`]]);
    }, 5_000);
  };
  await store('r1', '1');
  await store('r2', '2');
  await db.doc('rounds/r1').update({ ring: ['9'] });
  await db.doc('rounds/r1/participants/9').set({ state: 'alive', kills: 0, recentHitmen: [] });
  await db.doc('rounds/r2/participants/2').update({ kills: 1 });
  await vi.waitFor(() => expect(cache.state().participants['2'].kills).toBe(1));
  expect(cache.state()).toMatchObject({ roundId: 'r2', round: { ring: ['2'] } });
  expect(Object.keys(cache.state().participants)).toEqual(['2']);
});
