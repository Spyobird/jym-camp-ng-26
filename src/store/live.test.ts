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
  const db = new Firestore({ projectId: `test-${Date.now()}` });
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
