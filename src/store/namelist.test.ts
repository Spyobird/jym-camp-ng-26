import { expect, it } from 'vitest';
import { Firestore } from '@google-cloud/firestore';
import { checkEntryName, nameHas, nameKey, namelistStore, newEntry, parseCsv, planImport, searchNamelist } from './namelist.ts';

const sarah = { e1: newEntry('Sarah T') };

it('nameKey folds case and removes all whitespace', () => {
  for (const name of ['sarah t', 'Sarah T', 'SarahT', ' Sarah  T ', 'Sarah\tT']) expect(nameKey(name)).toBe('saraht');
});

it('parser: BOM, CRLF, a quoted name with a comma, doubled quotes', () => {
  expect(parseCsv('﻿Name,cabin\r\n"Tan, Ana",3\r\n"Bo ""Big"" K",4\r\n')).toEqual([
    ['Name', 'cabin'],
    ['Tan, Ana', '3'],
    ['Bo "Big" K', '4'],
  ]);
});

it('planner: a Name header in another case, extra columns ignored; a file with no name column is refused whole', () => {
  expect(planImport('email, NAME ,cabin\na@x,Ana L,3\nb@x,Ben 🎸,4', {})).toEqual({ added: ['Ana L', 'Ben 🎸'], skipped: [] });
  expect(planImport('first,last\nAna,L\n', {})).toEqual({ refusal: 'The file has no name column. Nothing was imported.' });
  expect(planImport('', {})).toHaveProperty('refusal');
});

it('planner: empty, too long, an existing entry and an earlier row are skipped with row number and reason; the rest are added', () => {
  const long = 'x'.repeat(61);
  expect(planImport(`name\nAna L\n\n${long}\n sarah  t\nana l\nBen K\n`, sarah)).toEqual({
    added: ['Ana L', 'Ben K'],
    skipped: [
      { row: 3, name: '', reason: 'empty' },
      { row: 4, name: long, reason: 'over 60 characters' },
      { row: 5, name: 'sarah  t', reason: 'already on the Namelist as Sarah T' },
      { row: 6, name: 'ana l', reason: 'same name as row 2' },
    ],
  });
});

it('planning the same file twice adds nothing the second time', () => {
  const file = 'name\nAna L\nBen K\n';
  const first = planImport(file, {});
  if (!('added' in first)) throw new Error('refused');
  const entries = Object.fromEntries(first.added.map((name, i) => [`e${i}`, newEntry(name)]));
  expect(planImport(file, entries)).toMatchObject({ added: [], skipped: [{ row: 2 }, { row: 3 }] });
});

it('planner: a garbled (not UTF-8) file and an unclosed quote are refused whole; blank rows do not count toward the cap', () => {
  expect(planImport('name\nRen\uFFFD Tan\n', {})).toHaveProperty('refusal');
  expect(planImport('name\nO"Brien\nAna L\n', {})).toHaveProperty('refusal');
  expect(planImport(`name\nAna L\n${',\n'.repeat(500)}`, {})).toMatchObject({ added: ['Ana L'] });
});

it('planner: more than 400 rows is refused whole', () => {
  expect(planImport(`name\n${Array.from({ length: 401 }, (_, i) => `P${i}`).join('\n')}`, {})).toHaveProperty('refusal');
});

it("name rule: another entry's name in another case and spacing is refused, naming the holder; own name in a new case is allowed", () => {
  expect(checkEntryName('  sARAH   t', sarah)).toEqual({ result: 'taken', holder: 'Sarah T' });
  expect(checkEntryName('sarah t', sarah, 'e1')).toEqual({ result: 'accepted', name: 'sarah t', nameKey: 'saraht' });
  expect(checkEntryName('  ', sarah)).toEqual({ result: 'empty' });
  expect(checkEntryName('x'.repeat(61), sarah)).toEqual({ result: 'tooLong' });
  expect(checkEntryName(` ${'é'.repeat(60)} `, {})).toMatchObject({ result: 'accepted' });
});

// Entries from names; claimed names are held by account '9'.
const namelistOf = (names: string[], claimed: string[] = []) =>
  Object.fromEntries(names.map((name) => [name, { ...newEntry(name), claimedBy: claimed.includes(name) ? '9' : null }]));

it('match rule: the whole name or any word starts with the typed text, ignoring case and extra spaces', () => {
  const john = namelistOf(['John Doe']);
  for (const typed of ['john', 'John D', 'doe', '  JOHN    d ']) expect(searchNamelist(typed, john)).toEqual({ result: 'one', id: 'John Doe' });
  for (const typed of ['ohn', 'Doe John']) expect(searchNamelist(typed, john)).toEqual({ result: 'none' });
});

it('under 3 characters: Too many matches unless it is an entry\'s whole name; nothing is offered as claimed', () => {
  const entries = namelistOf(['John Doe', 'Joan K']);
  expect(searchNamelist('jo', entries)).toEqual({ result: 'tooMany' });
  expect(searchNamelist('jo', namelistOf(['John Doe', 'Joan K'], ['John Doe', 'Joan K']))).toEqual({ result: 'tooMany' }); // flags nothing
  expect(searchNamelist(' jo ', namelistOf(['John Doe', 'Jo']))).toEqual({ result: 'one', id: 'Jo' });
});

it('search answer by unclaimed matches: one, two to eight in name order, more than eight, only claimed, none', () => {
  const smiths = (n: number) => Array.from({ length: n }, (_, i) => `Kid${i} Smith`);
  expect(searchNamelist('smith', namelistOf(smiths(1)))).toEqual({ result: 'one', id: 'Kid0 Smith' });
  expect(searchNamelist('smith', namelistOf(['Zed Smith', 'Amy Smith']))).toEqual({ result: 'several', ids: ['Amy Smith', 'Zed Smith'] });
  expect(searchNamelist('smith', namelistOf(smiths(8)))).toEqual({ result: 'several', ids: smiths(8) });
  expect(searchNamelist('smith', namelistOf(smiths(9)))).toEqual({ result: 'tooMany' });
  expect(searchNamelist('smith', namelistOf(['Amy Smith', 'Zed Smith'], ['Amy Smith', 'Zed Smith']))).toEqual({ result: 'claimed', ids: ['Amy Smith', 'Zed Smith'] });
  expect(searchNamelist('smith', namelistOf(['Amy Smith']))).toMatchObject({ result: 'one' });
  expect(searchNamelist('jones', namelistOf(['Amy Smith']))).toEqual({ result: 'none' });
  const nine = Array.from({ length: 9 }, (_, i) => `Tan ${i}`);
  expect(searchNamelist('tan', namelistOf(nine, nine))).toEqual({ result: 'claimed', ids: [] }); // too many to flag
  // A claimed entry is never offered: one unclaimed match beside a claimed one is Is this you? for the unclaimed one.
  expect(searchNamelist('smith', namelistOf(['Amy Smith', 'Zed Smith'], ['Amy Smith']))).toEqual({ result: 'one', id: 'Zed Smith' });
  expect(searchNamelist('smith', namelistOf([...smiths(3), 'Amy Smith'], ['Amy Smith']))).toEqual({ result: 'several', ids: smiths(3) });
});

it.each([
  ['Wei Ming', 'Tan Wei Ming'],
  ['Tan Wei Ming', 'Tan, Wei Ming'],
  ['tan wei', 'Tan,Wei Ming'],
  ['Jose', 'José'],
  ['Jose\u0301', 'José'],
  ['O’Brien', "Pat O'Brien"],
  ["O'Brien", 'Pat O’Brien'],
  ['OBrien', "Pat O'Brien"],
  ['Oʼbrien', "Pat O'Brien"],
  ['obrien mary ann', "O'Brien, Mary-Ann"],
  ['Beth', 'Elizabeth (Beth)'],
  ['Elizabeth Beth', 'Elizabeth (Beth)'],
  ['Siew Hoon', 'Ng Siew-Hoon'],
  ['siewhoon', 'Ng Siew-Hoon'],
  ['Siew-Hoon', 'Ng Siew Hoon'],
  ['JR Tan', 'J.R. Tan'],
  ['J R Tan', 'J.R. Tan'],
  ['J.R. Tan', 'JR Tan'],
  ['Kumar so Raju', 'Kumar s/o Raju'],
  ['s/o raju', 'Kumar S/O Raju'],
  ['Nurain', "Nur'Ain Binte Ali"],
  ['Ｔａｎ', 'Tan Wei Ming'],
  ['李明', '李明 Li Ming'],
  ['李明', 'Li Ming (李明)'],
  ['Li Ming', '李明 Li Ming'],
  ['李', '李'],
  ['John Lim ❤️', 'John Lim'],
  ['John Lim', 'John Lim ❤️ Tan'],
  ['John Lim Tan', 'John Lim ❤️ Tan'],
  ['கமலா', 'கமலா Kamala'],
])('search: %s finds %s', (typed, name) => {
  expect(searchNamelist(typed, namelistOf([name, 'Zed Q']))).toEqual({ result: 'one', id: name });
});

it('search: text inside a word, words in another order or run together, and other vowel signs do not match', () => {
  expect(searchNamelist('Li An', namelistOf(['Lian Goh', 'Tan Li An']))).toEqual({ result: 'one', id: 'Tan Li An' });
  for (const [typed, name] of [['eth', 'Elizabeth (Beth)'], ['Wei Ming Tan', 'Tan Wei Ming'], ['Soh', 'Kumar s/o Hari'], ['கமலி', 'கமலா']])
    expect(searchNamelist(typed, namelistOf([name]))).toEqual({ result: 'none' });
});

it('search: one Chinese character, two letters with punctuation, or no letters at all is Too many matches and flags nobody', () => {
  const names = ['李明 Li Ming', 'Kumar s/o Raju', 'Jo-Ann Tan'];
  for (const typed of ['李', '李!', 's/o', 'jo.', '...', '👍', ' ']) expect(searchNamelist(typed, namelistOf(names, names))).toEqual({ result: 'tooMany' });
});

it('search: names that fit the text equally are all offered', () => {
  for (const typed of ['jose', 'José']) expect(searchNamelist(typed, namelistOf(['José', 'Jose']))).toMatchObject({ result: 'several' });
  expect(searchNamelist('john lim', namelistOf(['John Lim', 'John Lim B']))).toEqual({ result: 'several', ids: ['John Lim', 'John Lim B'] });
});

it.each([['José', 'Jose'], ['Jose', 'José'], ['Lian', 'Li-An'], ['Li-An', 'Lian']])('search: with a whole name taken, the exact spelling wins: %s, not %s', (own, other) => {
  const names = [own, other, `${own} B`];
  expect(searchNamelist(own, namelistOf(names, [other]))).toEqual({ result: 'one', id: own });
  expect(searchNamelist(own, namelistOf(names, [own]))).toEqual({ result: 'claimed', ids: [own] });
  expect(searchNamelist(own, namelistOf(names, [own, other]))).toEqual({ result: 'claimed', ids: [own] });
});

it('search: the whole name of a claimed entry is Already claimed and flags only that entry, whatever else matches', () => {
  const lims = ['John Lim', 'John Lim B', 'John Lim C'];
  for (const typed of ['John Lim', ' john  lim. ']) expect(searchNamelist(typed, namelistOf(lims, ['John Lim', 'John Lim C']))).toEqual({ result: 'claimed', ids: ['John Lim'] });
  expect(searchNamelist('john lim b', namelistOf(lims, ['John Lim']))).toEqual({ result: 'one', id: 'John Lim B' });
  expect(searchNamelist('jose', namelistOf(['José', 'Jose Tan'], ['José']))).toEqual({ result: 'claimed', ids: ['José'] });
  const many = Array.from({ length: 9 }, (_, i) => `John Lim ${i}`);
  expect(searchNamelist('John Lim', namelistOf(['John Lim', ...many], ['John Lim']))).toEqual({ result: 'claimed', ids: ['John Lim'] });
});

it('desk search: any part of the name, with accents, case, punctuation and spaces at the ends ignored; nothing typed finds everyone', () => {
  for (const typed of ['jose', ' JOSÉ ', 'ose', 'obrien', 'O’B', 'é o', '', ' ']) expect(nameHas("José O'Brien", typed)).toBe(true);
  for (const typed of ['josa', 'brien jose']) expect(nameHas("José O'Brien", typed)).toBe(false);
});

it('name rule: composed and decomposed accents are one name, also against a nameKey stored before; an accent makes another name', () => {
  const [composed, decomposed] = ['José', 'Jose\u0301'];
  expect(nameKey(decomposed)).toBe(nameKey(composed));
  expect(planImport(`name\n${composed}\n${decomposed}\nJose\n`, {})).toMatchObject({ added: [composed, 'Jose'], skipped: [{ row: 3, reason: 'same name as row 2' }] });
  const old = { e1: { name: decomposed, nameKey: 'jose\u0301' } };
  for (const typed of [composed, decomposed]) expect(checkEntryName(typed, old)).toEqual({ result: 'taken', holder: decomposed });
  expect(checkEntryName('Jose', old)).toMatchObject({ result: 'accepted' });
});

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('two Add entry calls with the same name at once leave one entry', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  const namelist = namelistStore(db);
  const results = await Promise.all([namelist.add('Ana L'), namelist.add('ana l')]);
  expect(results.map((r) => r.result).sort()).toEqual(['accepted', 'taken']);
  expect((await db.collection('namelist').get()).size).toBe(1);
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('two imports of the same file at once add each name once', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  const namelist = namelistStore(db);
  await Promise.all([namelist.importCsv('name\nAna L\nBen K\n'), namelist.importCsv('name\nAna L\nBen K\n')]);
  expect((await db.collection('namelist').get()).docs.map((d) => d.data().name).sort()).toEqual(['Ana L', 'Ben K']);
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('two portalKey calls at once on one entry return the same key; an unknown entry and one held on Telegram get none', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  const namelist = namelistStore(db);
  await db.doc('namelist/e1').set(newEntry('Ana L'));
  await db.doc('namelist/e2').set({ ...newEntry('Ben K'), claimedBy: '7' });
  const [a, b] = await Promise.all([namelist.portalKey('e1', 'k1'), namelist.portalKey('e1', 'k2')]);
  expect(a).toEqual(b);
  const stored = (await db.doc('namelist/e1').get()).get('portalKey');
  expect(a).toEqual({ result: 'key', key: stored });
  await db.doc('namelist/e1').update({ claimedBy: 'web-e1' }); // the Portal player's own entry still gives it
  expect(await namelist.portalKey('e1', 'k3')).toEqual({ result: 'key', key: stored });
  expect(await namelist.portalKey('e2', 'k1')).toEqual({ result: 'held' });
  expect((await db.doc('namelist/e2').get()).data()).not.toHaveProperty('portalKey');
  expect(await namelist.portalKey('nope', 'k1')).toEqual({ result: 'unknown' });
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('Add entry and Edit name find a name stored with decomposed accents', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  const namelist = namelistStore(db);
  await db.doc('namelist/e1').set({ ...newEntry('Jose\u0301'), nameKey: 'jose\u0301' }); // as stored before nameKey was composed
  await db.doc('namelist/e2').set(newEntry('Ben K'));
  expect(await namelist.add('José')).toMatchObject({ result: 'taken' });
  expect(await namelist.editName('e2', 'José')).toMatchObject({ result: 'taken' });
  expect(await namelist.editName('e1', 'José')).toMatchObject({ result: 'accepted' });
  expect(await namelist.add('Jose')).toMatchObject({ result: 'accepted' });
});
