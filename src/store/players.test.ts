import { expect, it } from 'vitest';
import { Firestore, Timestamp } from '@google-cloud/firestore';
import { decideClaim, playerStore } from './players.ts';
import type { Player } from './players.ts';
import { newEntry } from './namelist.ts';
import type { Round } from '../engine/round.ts';

const JOINED = "🕶 Welcome to the ICA, John Doe.\nSit tight until the Round starts. If someone pulls your sash, tap Show my code and let them scan it. Keep our honour sacred.";
const john = newEntry('John Doe');
const ana: Player = { chatId: 7, entryId: 'e2', name: 'Ana L', telegramName: 'Ana', username: null, onRoster: true, joinedAt: Timestamp.now() };

it("claim decision: an unclaimed entry and a new account are claimed with joinRound's reply", () => {
  expect(decideClaim('1', john, undefined, undefined, undefined)).toEqual({ result: 'joined', reply: JOINED });
  expect(decideClaim('1', john, { ...ana, onRoster: false, entryId: null }, undefined, undefined)).toEqual({ result: 'joined', reply: JOINED }); // removed earlier
  const inPlay = { mode: 'Deathmatch', state: 'In play', ring: [] } as unknown as Round;
  expect(decideClaim('1', john, undefined, inPlay, undefined)).toMatchObject({ result: 'joined', participant: { state: 'waiting', kills: 0 } });
});

it('claim decision: an entry claimed by another account is Already claimed; an account on the Roster gets its name; no entry is Bad entry', () => {
  expect(decideClaim('1', { ...john, claimedBy: '2' }, undefined, undefined, undefined)).toEqual({ result: 'alreadyClaimed' });
  expect(decideClaim('7', john, ana, undefined, undefined)).toEqual({ result: 'onRoster', name: 'Ana L' });
  expect(decideClaim('7', { ...john, claimedBy: '2' }, ana, undefined, undefined)).toEqual({ result: 'onRoster', name: 'Ana L' });
  expect(decideClaim('1', undefined, undefined, undefined, undefined)).toEqual({ result: 'badEntry' });
});

const account = (id: string) => ({ userId: id, chatId: Number(id), telegramName: `User ${id}`, username: null });

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('two accounts claiming one entry at once leave one claim and one flag', async () => {
  const db = new Firestore({ projectId: `test-${Date.now()}` });
  await db.doc('namelist/e1').set(newEntry('John Doe'));
  const players = playerStore(db);
  const results = await Promise.all([players.claim(account('1'), 'e1'), players.claim(account('2'), 'e1')]);
  expect(results.map((r) => r.result).sort()).toEqual(['alreadyClaimed', 'joined']);
  const entry = (await db.doc('namelist/e1').get()).data()!;
  expect(entry.claimFlags).toHaveLength(1);
  expect((await db.collection('players').where('onRoster', '==', true).get()).docs.map((d) => d.id)).toEqual([entry.claimedBy]);
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('one account claiming two entries at once claims one', async () => {
  const db = new Firestore({ projectId: `test-${Date.now()}` });
  await db.doc('namelist/e1').set(newEntry('John Doe'));
  await db.doc('namelist/e2').set(newEntry('Jane Doe'));
  const players = playerStore(db);
  const results = await Promise.all([players.claim(account('1'), 'e1'), players.claim(account('1'), 'e2')]);
  expect(results.map((r) => r.result).sort()).toEqual(['joined', 'onRoster']);
  const claimed = (await db.collection('namelist').where('claimedBy', '==', '1').get()).docs.map((d) => d.id);
  expect(claimed).toHaveLength(1);
  expect((await db.doc('players/1').get()).data()).toMatchObject({ entryId: claimed[0], onRoster: true });
});
