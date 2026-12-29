import { expect, it, vi } from 'vitest';
import { Firestore, Timestamp, Transaction } from '@google-cloud/firestore';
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
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  await db.doc('namelist/e1').set(newEntry('John Doe'));
  const players = playerStore(db);
  const results = await Promise.all([players.claim(account('1'), 'e1'), players.claim(account('2'), 'e1')]);
  expect(results.map((r) => r.result).sort()).toEqual(['alreadyClaimed', 'joined']);
  const entry = (await db.doc('namelist/e1').get()).data()!;
  expect(entry.claimFlags).toHaveLength(1);
  expect((await db.collection('players').where('onRoster', '==', true).get()).docs.map((d) => d.id)).toEqual([entry.claimedBy]);
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('one account claiming two entries at once claims one', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  await db.doc('namelist/e1').set(newEntry('John Doe'));
  await db.doc('namelist/e2').set(newEntry('Jane Doe'));
  const players = playerStore(db);
  const results = await Promise.all([players.claim(account('1'), 'e1'), players.claim(account('1'), 'e2')]);
  expect(results.map((r) => r.result).sort()).toEqual(['joined', 'onRoster']);
  const claimed = (await db.collection('namelist').where('claimedBy', '==', '1').get()).docs.map((d) => d.id);
  expect(claimed).toHaveLength(1);
  expect((await db.doc('players/1').get()).data()).toMatchObject({ entryId: claimed[0], onRoster: true });
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('a Portal claim replaces the key and leaves only its reply in the stored messages; the old key is then refused; a second claim changes nothing; a Telegram claim stores neither', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  await db.doc('namelist/e1').set({ ...newEntry('John Doe'), portalKey: 'k1' });
  await db.doc('namelist/e2').set(newEntry('Jane Doe'));
  await db.doc('portalMessages/web-e1').set({ messages: [{ at: 1, text: 'for the previous holder' }] });
  const players = playerStore(db);
  const portal = { userId: 'web-e1', chatId: null, telegramName: 'Portal', username: null };
  const messages = async () => (await db.doc('portalMessages/web-e1').get()).data();

  expect(await players.claim(portal, 'e1', { key: 'k1', newKey: 'k2' })).toMatchObject({ result: 'joined' });
  const portalKey = async () => (await db.doc('namelist/e1').get()).get('portalKey');
  expect(await portalKey()).toBe('k2');
  expect(await players.claim(portal, 'e1', { key: 'k1', newKey: 'k3' })).toEqual({ result: 'badEntry' }); // another browser on the old link
  const first = await messages();
  expect(first).toEqual({ messages: [{ at: expect.any(Number), text: JOINED }] });
  expect(await players.claim(portal, 'e1', { key: 'k2', newKey: 'k3' })).toMatchObject({ result: 'onRoster' });
  expect(await portalKey()).toBe('k2');
  expect(await messages()).toEqual(first);
  await players.claim(account('1'), 'e2');
  expect((await db.doc('namelist/e2').get()).data()).not.toHaveProperty('portalKey');
  expect((await db.collection('portalMessages').get()).docs.map((d) => d.id)).toEqual(['web-e1']);
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("a Portal claim whose key is no longer the entry's is a Bad entry with nothing written", async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  const players = playerStore(db);
  const portal = { userId: 'web-e1', chatId: null, telegramName: 'Portal', username: null };
  // Cleared by Ask again, never made, empty, and replaced by a new link; each with the key an old session holds.
  for (const [portalKey, held] of [[null, 'k1'], [undefined, ''], ['', ''], ['k2', 'k1']] as const) {
    const entry = { ...newEntry('John Doe'), ...(portalKey !== undefined && { portalKey }) };
    await db.doc('namelist/e1').set(entry);
    expect(await players.claim(portal, 'e1', { key: held, newKey: 'k3' })).toEqual({ result: 'badEntry' });
    expect((await db.doc('namelist/e1').get()).data()).toEqual(entry);
  }
  for (const written of ['players', 'portalMessages']) expect((await db.collection(written).get()).size).toBe(0);
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("a late joiner's claim in a running Deathmatch writes their waiting participant", async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  await db.doc('namelist/e1').set(newEntry('John Doe'));
  await db.doc('rounds/r1').set({ mode: 'Deathmatch', state: 'In play', ring: ['2', '3'] });
  await db.doc('config/current').set({ currentRoundId: 'r1' });
  expect(await playerStore(db).claim(account('1'), 'e1')).toMatchObject({ result: 'joined', reply: expect.stringContaining('next Rotation') });
  expect((await db.doc('rounds/r1/participants/1').get()).data()).toMatchObject({ state: 'waiting', kills: 0 });
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('a Portal claim whose commit reply is lost is still joined, with its own new key', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  await db.doc('namelist/e1').set({ ...newEntry('John Doe'), portalKey: 'k1' });
  const proto = Transaction.prototype as unknown as { commit(): Promise<void> };
  const commit = proto.commit;
  const lossy = vi.spyOn(proto, 'commit').mockImplementationOnce(async function (this: unknown) {
    await commit.call(this as never);
    throw Object.assign(new Error('14 UNAVAILABLE: the reply was lost'), { code: 14 });
  });
  const portal = { userId: 'web-e1', chatId: null, telegramName: 'Portal', username: null };
  expect(await playerStore(db).claim(portal, 'e1', { key: 'k1', newKey: 'k2' })).toMatchObject({ result: 'joined' });
  expect(lossy).toHaveBeenCalled();
  lossy.mockRestore();
  expect((await db.doc('namelist/e1').get()).data()).toMatchObject({ claimedBy: 'web-e1', portalKey: 'k2' });
  expect((await db.doc('portalMessages/web-e1').get()).data()).toEqual({ messages: [{ at: expect.any(Number), text: JOINED }] });
});
