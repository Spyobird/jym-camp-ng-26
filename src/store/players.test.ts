import { expect, it } from 'vitest';
import { Firestore } from '@google-cloud/firestore';
import { decideName, nameKey, playerStore } from './players.ts';
import type { Player } from './players.ts';

const awaiting: Player = { chatId: 1, onRoster: false, joinState: 'awaitingName' };
const sarah = { id: '7', chatId: 7, name: 'Sarah T', nameKey: 'saraht', onRoster: true, joinState: 'joined' as const };

it('nameKey folds case and removes all whitespace', () => {
  for (const name of ['sarah t', 'Sarah T', 'SarahT', ' Sarah  T ', 'Sarah\tT']) expect(nameKey(name)).toBe('saraht');
});

it("refuses a name matching another Roster player's nameKey, naming the holder", () => {
  expect(decideName('1', 'sarah t', awaiting, [sarah])).toEqual({ result: 'taken', holder: 'Sarah T' });
  expect(decideName('1', 'SarahT', awaiting, [sarah])).toEqual({ result: 'taken', holder: 'Sarah T' });
});

it("does not count the player's own current name, an off-Roster player's name, or a near-match", () => {
  expect(decideName('7', 'Sarah T', { ...sarah, joinState: 'awaitingName' }, [sarah]).result).toBe('accepted');
  expect(decideName('1', 'Sarah T', awaiting, [{ ...sarah, onRoster: false }]).result).toBe('accepted');
  expect(decideName('1', 'Sarah Tan', awaiting, [sarah])).toEqual({ result: 'accepted', name: 'Sarah Tan', nameKey: 'sarahtan' });
});

it('trims the name; an empty one is refused; not awaiting a name is ignored', () => {
  expect(decideName('1', '  Ana L \n', awaiting, [])).toEqual({ result: 'accepted', name: 'Ana L', nameKey: 'anal' });
  expect(decideName('1', '   ', awaiting, [])).toEqual({ result: 'empty' });
  expect(decideName('1', 'Ana L', undefined, [])).toEqual({ result: 'ignored' });
  expect(decideName('7', 'Ana L', sarah, [])).toEqual({ result: 'ignored' });
});

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('two accounts submitting the same name at once leave exactly one on the Roster', async () => {
  const db = new Firestore({ projectId: `test-${Date.now()}` });
  const players = playerStore(db);
  await Promise.all([players.startJoin('1', 1), players.startJoin('2', 2)]);
  const results = await Promise.all([players.submitName('1', 'Ana L'), players.submitName('2', 'ana l')]);
  expect(results.map((r) => r.result).sort()).toEqual(['accepted', 'taken']);
  expect(await players.roster()).toHaveLength(1);
});
