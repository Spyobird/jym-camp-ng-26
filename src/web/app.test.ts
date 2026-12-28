import { afterEach, expect, it, vi } from 'vitest';
import { Timestamp } from '@google-cloud/firestore';
import type { Firestore } from '@google-cloud/firestore';
import { createApp } from './app.ts';
import { decideClaim } from '../store/players.ts';
import { checkEntryName, heldOnTelegram, newEntry, planImport } from '../store/namelist.ts';
import type { Entry, Namelist } from '../store/namelist.ts';
import type { Photo, Photos } from '../store/photos.ts';
import type { Player, Players } from '../store/players.ts';
import type { Rounds } from '../store/rounds.ts';
import type { Code, Game, Round } from '../engine/round.ts';
import type { Outbound } from '../bot/sendQueue.ts';
import { playerView } from '../engine/playerView.ts';
import { showMyCode } from '../engine/code.ts';
import { targetOf } from '../engine/ring.ts';
import { qrPng } from '../bot/qr.ts';

// No Firestore needed for these routes; the Roster comes from a stand-in.
const roster = [{ id: '42', name: 'Ana L' }];
// In-memory stand-in for the Round store: an outcome's writes are merged one level deep (participants two); a null death is deleted;
// a player write of onRoster false takes them off the Roster; Namelist writes are merged into the entries;
// codes are kept by token, and a refusal's messages go out too.
let game: Game = { participants: {}, roster: [{ ...roster[0], chatId: 42 }] };
const outbound: Outbound[] = [];
const codes: Record<string, Code> = {};
const rounds: Rounds = {
  current: async () => game,
  runCommand: async (command, codeToken) => {
    const outcome = command({ ...game, code: codeToken ? codes[codeToken] : undefined });
    outbound.push(...(outcome.messages ?? []));
    if ('refusal' in outcome) return outcome;
    if (outcome.code) codes[outcome.code.token] = outcome.code;
    for (const [id, e] of Object.entries(outcome.namelist ?? {})) entries[id] = { ...entries[id], ...e };
    game = {
      ...game,
      roster: game.roster.filter((p) => outcome.players?.[p.id]?.onRoster !== false),
      config: { ...game.config, ...outcome.config },
      round: outcome.round ? ({ ...game.round, ...outcome.round } as Round) : game.round, // no Round stays no Round
      participants: Object.fromEntries(
        Object.entries({ ...game.participants, ...outcome.participants }).map(([id, p]) => [id, { ...game.participants[id], ...p }]),
      ) as Game['participants'],
      deaths: Object.fromEntries(Object.entries({ ...game.deaths, ...outcome.deaths }).filter(([, d]) => d)) as Game['deaths'],
    };
    return outcome;
  },
};
// In-memory stand-in for the Namelist store, on the same pure rules.
const entries: Record<string, Entry> = {};
let nextEntry = 0;
const namelist: Namelist = {
  importCsv: async (text) => {
    const plan = planImport(text, entries);
    if ('added' in plan) for (const name of plan.added) entries[`e${++nextEntry}`] = newEntry(name);
    return plan;
  },
  add: async (typed) => {
    const check = checkEntryName(typed, entries);
    if (check.result === 'accepted') entries[`e${++nextEntry}`] = newEntry(check.name);
    return check;
  },
  editName: async (id, typed) => {
    if (!entries[id]) return { result: 'unknown' };
    const check = checkEntryName(typed, entries, id);
    if (check.result !== 'accepted') return check;
    entries[id] = { ...entries[id], name: check.name, nameKey: check.nameKey };
    game = { ...game, roster: game.roster.map((p) => (p.id === entries[id].claimedBy ? { ...p, name: check.name } : p)) }; // the player's name copy
    return check;
  },
  dismissFlag: async (id, at) => {
    if (!entries[id]) return false;
    entries[id] = { ...entries[id], claimFlags: entries[id].claimFlags.filter((f) => f.at !== at) };
    return true;
  },
  portalKey: async (id, newKey) => {
    if (!entries[id]) return { result: 'unknown' };
    if (heldOnTelegram(id, entries[id])) return { result: 'held' };
    entries[id] = { ...entries[id], portalKey: entries[id].portalKey || newKey };
    return { result: 'key', key: entries[id].portalKey! };
  },
};
// In-memory stand-in for the photo store: a save sets the entry's photoAt and clears its file_id, as the transaction does.
const stored: Record<string, Photo> = {};
const photos: Photos = {
  save: async (id, jpeg) => {
    if (!entries[id]) return undefined;
    stored[id] = { jpeg, takenAt: Date.now() };
    entries[id] = { ...entries[id], photoAt: stored[id].takenAt, photoFileId: null };
    return stored[id].takenAt;
  },
  get: async (id) => stored[id],
  setFileId: async () => {},
  clearFileId: async () => {},
};
// The listener cache stand-in serves the same Game and Namelist, and the claiming accounts.
const accounts: Record<string, Player> = {};
// In-memory stand-in for the player store, with the claim on the same pure rule; claims records what each was asked with.
const claims: Parameters<Players['claim']>[] = [];
const players: Players = {
  claim: async (account, id, link) => {
    claims.push([account, id, link]);
    if (account.chatId === null && (!entries[id]?.portalKey || entries[id].portalKey !== link?.key)) return { result: 'badEntry' };
    const decision = decideClaim(account.userId, entries[id], accounts[account.userId], undefined, undefined);
    if (decision.result === 'alreadyClaimed') await players.flag(account, [id]);
    if (decision.result === 'joined') {
      const { chatId, telegramName, username, userId } = account;
      entries[id] = { ...entries[id], claimedBy: userId, ...(chatId === null && { portalKey: link!.newKey }) };
      accounts[userId] = { chatId, entryId: id, name: entries[id].name, telegramName, username, onRoster: true, joinedAt: Timestamp.now() };
      game = { ...game, roster: [...game.roster, { id: userId, name: entries[id].name, chatId, entryId: id }] };
    }
    return decision;
  },
  flag: async ({ telegramName, username }, ids) => {
    for (const id of ids) entries[id] = { ...entries[id], claimFlags: [...entries[id].claimFlags, { at: 1, telegramName, username }] };
  },
};
let ready: Promise<unknown> | undefined;
let portalMessages: Record<string, { messages: { at: number; text: string }[] }> = {};
const cache = { get ready() { return ready; }, state: () => ({ ...game, names: Object.fromEntries(game.roster.map((p) => [p.id, p.name])), players: accounts, deaths: game.deaths ?? {}, namelist: entries, portalMessages }) };
let botUsername: string | undefined = 'night_game_bot';
const deps = { adminPasscode: 'letmein', db: {} as Firestore, namelist, players, photos, rounds, cache, botUsername: () => botUsername, publicBaseUrl: 'https://game.example' };
const app = createApp(deps);

const login = (passcode: unknown) =>
  app.request('/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });

const sessionCookie = (res: Response) => res.headers.get('set-cookie')!.split(';')[0];

afterEach(() => vi.useRealTimers());

it('refuses every /api/admin/* route without a session', async () => {
  expect((await app.request('/api/admin/state')).status).toBe(401);
  expect((await app.request('/api/admin/anything')).status).toBe(401);
});

it('refuses a forged session cookie', async () => {
  const res = await app.request('/api/admin/state', { headers: { cookie: 'session=99999999999999' } });
  expect(res.status).toBe(401);
});

it('refuses a wrong passcode', async () => {
  for (const passcode of ['wrong', '', undefined, 42]) {
    const res = await login(passcode);
    expect(res.status).toBe(401);
    expect(res.headers.get('set-cookie')).toBeNull();
  }
});

it('the right passcode sets an HttpOnly 24-hour session that opens /api/admin/*', async () => {
  const res = await login('letmein');
  expect(res.status).toBe(200);
  expect(res.headers.get('set-cookie')).toMatch(/Max-Age=86400.*HttpOnly/);

  const state = await app.request('/api/admin/state', { headers: { cookie: sessionCookie(res) } });
  expect(state.status).toBe(200);
});

it('/api/admin/state returns the Roster', async () => {
  const cookie = sessionCookie(await login('letmein'));
  expect((await (await app.request('/api/admin/state', { headers: { cookie } })).json()).roster).toEqual([{ ...roster[0], photoAt: null }]);
});

it('refuses a session after 24 hours', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const cookie = sessionCookie(await login('letmein'));
  vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
  expect((await app.request('/api/admin/state', { headers: { cookie } })).status).toBe(401);
});

const post = async (path: string, body?: unknown) => {
  const cookie = sessionCookie(await login('letmein'));
  const res = await app.request(path, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};

it('Import Namelist, Add entry and Edit name answer with the added count, skipped rows and refusals; /api/admin/state lists the entries', async () => {
  const cookie = sessionCookie(await login('letmein'));
  const importCsv = async (csv: string) => {
    const res = await app.request('/api/admin/namelist/import', { method: 'POST', headers: { cookie, 'content-type': 'text/csv' }, body: csv });
    return { status: res.status, body: await res.json() };
  };
  expect(await importCsv('email,cabin\na@x,3\n')).toEqual({ status: 400, body: { error: 'The file has no name column. Nothing was imported.' } });
  expect(await importCsv('﻿Name,cabin\r\nAna L,3\r\n,4\r\nana l,5\r\n')).toEqual({
    status: 200,
    body: { added: 1, skipped: [{ row: 3, name: '', reason: 'empty' }, { row: 4, name: 'ana l', reason: 'same name as row 2' }] },
  });

  expect(await post('/api/admin/namelist', { name: ' Sarah T ' })).toEqual({ status: 200, body: { ok: true } });
  expect(await post('/api/admin/namelist', { name: 'sarah  t' })).toEqual({ status: 409, body: { error: 'Sarah T already has that name.' } });
  expect(await post('/api/admin/namelist', { name: ' ' })).toEqual({ status: 400, body: { error: 'Type a name.' } });
  expect(await post('/api/admin/namelist', { name: 'x'.repeat(61) })).toEqual({ status: 400, body: { error: 'Keep the name to 60 characters.' } });

  const state = async () => (await (await app.request('/api/admin/state', { headers: { cookie } })).json()).namelist;
  const ana = (await state()).find((e: { name: string }) => e.name === 'Ana L');
  expect(await state()).toEqual([
    { id: ana.id, name: 'Ana L', photoAt: null, account: null, flags: [] },
    { id: expect.any(String), name: 'Sarah T', photoAt: null, account: null, flags: [] },
  ]);
  expect(await post(`/api/admin/namelist/${ana.id}/name`, { name: 'SARAH t' })).toEqual({ status: 409, body: { error: 'Sarah T already has that name.' } });
  expect(await post(`/api/admin/namelist/${ana.id}/name`, { name: '' })).toEqual({ status: 400, body: { error: 'Type a name.' } });
  expect(await post('/api/admin/namelist/nope/name', { name: 'Bo K' })).toEqual({ status: 404, body: { error: 'No such Namelist entry.' } });
  expect(await post(`/api/admin/namelist/${ana.id}/name`, { name: 'ana l' })).toEqual({ status: 200, body: { ok: true } });
  expect(await post(`/api/admin/namelist/${ana.id}/name`, { name: 'Ana Lim' })).toEqual({ status: 200, body: { ok: true } });
  expect((await state())[0]).toEqual({ id: ana.id, name: 'Ana Lim', photoAt: null, account: null, flags: [] });
});

it('Take photo: over 700 KB, a PNG and an unknown entry are refused; a saved photo sets photoAt, clears the file_id and reads back with a cache header', async () => {
  const cookie = sessionCookie(await login('letmein'));
  entries.p1 = { ...newEntry('Pia P'), photoFileId: 'old' };
  const upload = async (id: string, body: Uint8Array<ArrayBuffer>) => {
    const res = await app.request(`/api/admin/namelist/${id}/photo`, { method: 'POST', headers: { cookie, 'content-type': 'image/jpeg' }, body });
    return { status: res.status, body: await res.json() };
  };
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const big = new Uint8Array(700 * 1024 + 1);
  big.set([0xff, 0xd8, 0xff]);
  const photo = (q = '') => app.request(`/api/admin/namelist/p1/photo${q}`, { headers: { cookie } });

  expect((await photo()).status).toBe(404); // no photo yet
  expect(await upload('p1', big)).toEqual({ status: 413, body: { error: 'The photo is over 700 KB.' } });
  expect(await upload('p1', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toEqual({ status: 400, body: { error: 'The photo is not a JPEG.' } });
  expect(await upload('nope', jpeg)).toEqual({ status: 404, body: { error: 'No such Namelist entry.' } });
  expect(entries.p1).toMatchObject({ photoAt: null, photoFileId: 'old' });

  const saved = await upload('p1', jpeg);
  expect(saved).toEqual({ status: 200, body: { photoAt: expect.any(Number) } });
  expect(entries.p1).toMatchObject({ photoAt: saved.body.photoAt, photoFileId: null });
  const state = (await (await app.request('/api/admin/state', { headers: { cookie } })).json()).namelist;
  expect(state.find((e: { id: string }) => e.id === 'p1')).toMatchObject({ photoAt: saved.body.photoAt });

  const res = await photo(`?t=${saved.body.photoAt}`);
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toBe('image/jpeg');
  expect(res.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(jpeg);
});

it('the photo routes need a session', async () => {
  expect((await app.request('/api/admin/namelist/p1/photo', { method: 'POST', body: new Uint8Array([0xff, 0xd8, 0xff]) })).status).toBe(401);
  expect((await app.request('/api/admin/namelist/p1/photo', { method: 'POST', body: new Uint8Array(800 * 1024) })).status).toBe(401);
  expect((await app.request('/api/admin/namelist/p1/photo')).status).toBe(401);
});

it('the join-QR route: a PNG of the entry\'s join link; 404 unknown entry; 503 until the bot username is known; 401 without a session', async () => {
  const cookie = sessionCookie(await login('letmein'));
  entries.q1 = newEntry('Quinn Q');
  const qr = (id: string) => app.request(`/api/admin/namelist/${id}/join-qr`, { headers: { cookie } });
  const res = await qr('q1');
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toBe('image/png');
  expect(Buffer.from(await res.arrayBuffer())).toEqual(qrPng('https://t.me/night_game_bot?start=join_q1')); // qrPng is deterministic
  expect((await qr('nope')).status).toBe(404);
  botUsername = undefined;
  expect((await qr('q1')).status).toBe(503);
  botUsername = 'night_game_bot';
  expect((await app.request('/api/admin/namelist/q1/join-qr')).status).toBe(401);
});

it('the Namelist routes need a session', async () => {
  for (const path of ['/api/admin/namelist/import', '/api/admin/namelist', '/api/admin/namelist/e1/name']) {
    expect((await app.request(path, { method: 'POST', body: 'name\nZed Q\n' })).status).toBe(401);
  }
});

// Sarah T's entry e7 claimed by account 7, with two refused claims flagged.
function claimedSarah() {
  entries.e7 = { ...newEntry('Sarah T'), claimedBy: '7', claimFlags: [{ at: 1, telegramName: 'Joker', username: 'jk' }, { at: 2, telegramName: 'Bo', username: null }] };
  accounts['7'] = { chatId: 7, entryId: 'e7', name: 'Sarah T', telegramName: 'Sarah Tan', username: 'saraht', onRoster: true, joinedAt: {} as Player['joinedAt'] };
  game = { participants: {}, roster: [{ id: '42', name: 'Ana L', chatId: 42 }, { id: '7', name: 'Sarah T', chatId: 7, entryId: 'e7' }] };
}

it("Edit name on a claimed entry updates the player's name copy; the Namelist row shows the claiming account and its flags; the rename route is gone", async () => {
  claimedSarah();
  const cookie = sessionCookie(await login('letmein'));
  const state = async () => (await app.request('/api/admin/state', { headers: { cookie } })).json();
  expect((await state()).namelist.find((e: { id: string }) => e.id === 'e7')).toEqual({
    id: 'e7',
    name: 'Sarah T',
    photoAt: null,
    account: { telegramName: 'Sarah Tan', username: 'saraht' },
    flags: entries.e7.claimFlags,
  });
  expect(await post('/api/admin/namelist/e7/name', { name: 'Sarah Tan' })).toEqual({ status: 200, body: { ok: true } });
  expect((await state()).roster.find((p: { id: string }) => p.id === '7')).toMatchObject({ name: 'Sarah Tan', entryId: 'e7', telegramName: 'Sarah Tan', username: 'saraht' });
  expect((await app.request('/api/admin/players/7/rename', { method: 'POST', headers: { cookie } })).status).toBe(404);
});

it('Dismiss flag removes that one flag', async () => {
  claimedSarah();
  expect(await post('/api/admin/namelist/e7/flags/dismiss', { at: 1 })).toEqual({ status: 200, body: { ok: true } });
  expect(entries.e7.claimFlags).toEqual([{ at: 2, telegramName: 'Bo', username: null }]);
  expect(await post('/api/admin/namelist/e7/flags/dismiss', {})).toEqual({ status: 400, body: { error: 'Which flag?' } });
  expect(await post('/api/admin/namelist/nope/flags/dismiss', { at: 2 })).toEqual({ status: 404, body: { error: 'No such Namelist entry.' } });
  expect((await app.request('/api/admin/namelist/e7/flags/dismiss', { method: 'POST' })).status).toBe(401);
});

it('Ask again is a Remove with the Ask again message: off the Roster, the entry not joined, flags kept; a second press is refused', async () => {
  claimedSarah();
  outbound.length = 0;
  expect(await post('/api/admin/players/7/ask-again')).toEqual({ status: 200, body: { ok: true } });
  expect(outbound).toEqual([{ playerId: '7', roundId: '', chatId: 7, text: "🕶 Apologies 47, the ICA can't match you to your file. Give me your name again, the way you signed up." }]);
  expect(entries.e7).toMatchObject({ claimedBy: null, claimFlags: [{ at: 1 }, { at: 2 }] });
  expect(game.roster.map((p) => p.id)).toEqual(['42']);
  expect(await post('/api/admin/players/7/ask-again')).toEqual({ status: 409, body: { error: 'Not on the Roster.' } });
  expect((await app.request('/api/admin/players/42/ask-again', { method: 'POST' })).status).toBe(401);
});

it('Start Round starts a Deathmatch at Rotation 0 and messages every Roster player; a second press is refused with the current state', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const cookie = sessionCookie(await login('letmein'));
  const state = async () => (await app.request('/api/admin/state', { headers: { cookie } })).json();
  game = { participants: {}, roster: [{ id: '42', name: 'Ana L', chatId: 42 }, { id: '7', name: 'Sarah T', chatId: 7 }, { id: '9', name: 'Ben K', chatId: 9 }] };
  outbound.length = 0;
  expect(await state()).toMatchObject({ controls: expect.arrayContaining(['Start Round']), lastSettings: {} });

  expect(await post('/api/admin/start-round', { timeLimitMinutes: 45 })).toEqual({ status: 200, body: { ok: true } });
  const now = Date.now();
  const after = await state();
  expect(after).toMatchObject({
    roster: [
      { id: '42', name: 'Ana L', state: 'alive' },
      { id: '7', name: 'Sarah T', state: 'alive' },
      { id: '9', name: 'Ben K', state: 'alive' },
    ],
    round: { mode: 'Deathmatch', state: 'In play', currentRotation: 0, nextRotationAt: now + 5 * 60_000, endsAt: now + 45 * 60_000 },
    lastSettings: { Deathmatch: { timeLimitMinutes: 45 } },
  });
  expect(after.controls).not.toContain('Start Round');
  // The Top ring settings default to 10 from 20 players; three players are one loop.
  expect(game.round!.settings).toEqual({ timeLimitMinutes: 45, rotationMinutes: 5, topRingSize: 10, topRingSplitAt: 20 });
  expect(game.config!.lastSettings).toEqual({ Deathmatch: { timeLimitMinutes: 45, rotationMinutes: 5, topRingSize: 10, topRingSplitAt: 20 } });
  expect(game.round!.topCount).toBe(0);
  expect(outbound.map((m) => m.playerId).sort()).toEqual(['42', '7', '9']);
  for (const m of outbound) expect(targetOf(game.round!.ring, m.playerId)).not.toBe(m.playerId);

  expect(await post('/api/admin/start-round', { timeLimitMinutes: 45 })).toEqual({
    status: 409,
    body: { error: 'A Round is already running (In play). Start is refused until its result is confirmed.' },
  });
  expect(outbound).toHaveLength(3);
});

it('Start Round stores the Top ring settings given in the Round and in lastSettings; a size of 1 is refused', async () => {
  game = { participants: {}, roster: [{ id: '42', name: 'Ana L', chatId: 42 }, { id: '7', name: 'Sarah T', chatId: 7 }] };
  expect(await post('/api/admin/start-round', { timeLimitMinutes: 30, topRingSize: 1, topRingSplitAt: 20 })).toEqual({
    status: 409,
    body: { error: 'The Top ring size must be 0 (off) or a whole number of 2 or more.' },
  });
  expect(await post('/api/admin/start-round', { timeLimitMinutes: 30, topRingSize: 4, topRingSplitAt: 8 })).toEqual({ status: 200, body: { ok: true } });
  expect(game.round!.settings).toEqual({ timeLimitMinutes: 30, rotationMinutes: 5, topRingSize: 4, topRingSplitAt: 8 });
  expect(game.config!.lastSettings).toEqual({ Deathmatch: { timeLimitMinutes: 30, rotationMinutes: 5, topRingSize: 4, topRingSplitAt: 8 } });
});

it('/api/board is open, served from the cache: mode, timer end, Round end, Top Kills and the server time', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const now = Date.now();
  game = {
    participants: { '42': { state: 'dead', kills: 2, recentHitmen: [] }, '7': { state: 'alive', kills: 0, recentHitmen: [] } },
    roster: [{ id: '42', name: 'Ana L', chatId: 42 }, { id: '7', name: 'Sarah T', chatId: 7 }],
    round: { mode: 'Deathmatch', state: 'In play', settings: { timeLimitMinutes: 45 }, startedAt: now, endsAt: now + 45 * 60_000, anchorAt: now, anchorRotation: 0, currentRotation: 0, ring: ['42', '7'] },
  };
  const res = await app.request('/api/board');
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({
    mode: 'Deathmatch',
    timerEndsAt: now + 5 * 60_000,
    caption: 'until the next Rotation',
    roundEndsAt: now + 45 * 60_000,
    topKills: [{ name: 'Ana L', kills: 2 }],
    serverTime: now,
  });
});

it('End Round now and Confirm result: one press each, a second press refused with the current state; the Last result shows until the next Start', async () => {
  const cookie = sessionCookie(await login('letmein'));
  const state = async () => (await app.request('/api/admin/state', { headers: { cookie } })).json();
  game = { participants: {}, roster: [{ id: '42', name: 'Ana L', chatId: 42 }, { id: '7', name: 'Sarah T', chatId: 7 }] };
  await post('/api/admin/start-round', { timeLimitMinutes: 45 });
  game.participants['7'].kills = 2;
  outbound.length = 0;

  expect((await state()).controls).toContain('End Round now');
  expect(await post('/api/admin/end-round-now')).toEqual({ status: 200, body: { ok: true } });
  expect(await post('/api/admin/end-round-now')).toEqual({ status: 409, body: { error: 'Not offered: the Round is Wrap-up.' } });
  expect(await state()).toMatchObject({ round: { state: 'Wrap-up' }, controls: expect.arrayContaining(['Confirm result', 'HQ entry']) });

  expect(await post('/api/admin/confirm-result')).toEqual({ status: 200, body: { ok: true } });
  expect(await post('/api/admin/confirm-result')).toEqual({ status: 409, body: { error: 'Not offered: the Round is No Round.' } });
  const after = await state();
  expect(after.round).toBeUndefined();
  expect(after.lastResult.map((l: { name: string; position: number }) => [l.position, l.name])).toEqual([[1, 'Sarah T'], [2, 'Ana L']]);
  expect(outbound).toHaveLength(4); // the Wrap-up message and the result, to each player once
});

it('Pause and Resume: one press each, a second press refused with the current state; the Round bar shows the stopped clock', async () => {
  const cookie = sessionCookie(await login('letmein'));
  const state = async () => (await app.request('/api/admin/state', { headers: { cookie } })).json();
  game = { participants: {}, roster: [{ id: '42', name: 'Ana L', chatId: 42 }, { id: '7', name: 'Sarah T', chatId: 7 }] };
  await post('/api/admin/start-round', { timeLimitMinutes: 45 });

  expect(await post('/api/admin/pause')).toEqual({ status: 200, body: { ok: true } });
  expect(await post('/api/admin/pause')).toEqual({ status: 409, body: { error: 'Not offered: the Round is Paused.' } });
  expect(await state()).toMatchObject({ round: { state: 'Paused', nextRotationAt: null, pausedAt: expect.any(Number) }, controls: expect.arrayContaining(['Resume']) });

  expect(await post('/api/admin/resume')).toEqual({ status: 200, body: { ok: true } });
  expect(await post('/api/admin/resume')).toEqual({ status: 409, body: { error: 'Not offered: the Round is In play.' } });
  expect(await state()).toMatchObject({ round: { state: 'In play', currentRotation: 1, pausedAt: null } });
});

it('Broadcast sends the text to the whole Roster with no Round; a non-string text is a 400, a refusal a 409, no session a 401', async () => {
  game = { participants: {}, roster: [{ id: '42', name: 'Ana L', chatId: 42 }, { id: '7', name: 'Sarah T', chatId: 7 }, { id: '9', name: 'Ben K', chatId: 9 }] };
  expect(await post('/api/admin/players/9/remove')).toEqual({ status: 200, body: { ok: true } }); // none to a removed player
  outbound.length = 0;
  expect(await post('/api/admin/broadcast', { text: 'Side job at the lake.' })).toEqual({ status: 200, body: { ok: true, sent: 2 } });
  expect(outbound.map((m) => [m.playerId, m.text])).toEqual([
    ['42', '📣 Word from HQ, 47:\nSide job at the lake.'],
    ['7', '📣 Word from HQ, 47:\nSide job at the lake.'],
  ]);
  for (const body of [{}, { text: 42 }, undefined]) expect(await post('/api/admin/broadcast', body)).toEqual({ status: 400, body: { error: 'Type a message first.' } });
  expect(await post('/api/admin/broadcast', { text: '   ' })).toEqual({ status: 409, body: { error: 'Type a message first.' } });
  expect(outbound).toHaveLength(2);
  const res = await app.request('/api/admin/broadcast', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'Hi' }) });
  expect(res.status).toBe(401);
  expect(outbound).toHaveLength(2);
});

it('Enter death records an HQ death with its puller and lists it; a second entry is refused showing the first record', async () => {
  const cookie = sessionCookie(await login('letmein'));
  const state = async () => (await app.request('/api/admin/state', { headers: { cookie } })).json();
  game = { participants: {}, roster: [{ id: '42', name: 'Ana L', chatId: 42 }, { id: '7', name: 'Sarah T', chatId: 7 }, { id: '9', name: 'Ben K', chatId: 9 }] };
  await post('/api/admin/start-round', { timeLimitMinutes: 45 });
  const hitman = game.round!.ring.find((id) => targetOf(game.round!.ring, id) === '7')!;
  expect((await state()).roster.find((p: { id: string }) => p.id === '7').hitmen).toEqual([{ id: hitman, name: game.roster.find((p) => p.id === hitman)!.name, rotation: 0 }]);
  outbound.length = 0;

  expect(await post('/api/admin/players/7/death', { pullerId: '42' })).toEqual({ status: 200, body: { ok: true } });
  expect(outbound.map((m) => m.playerId)).toEqual(['7', '42', hitman]);
  const first = { playerId: '7', name: 'Sarah T', puller: 'Ana L', source: 'HQ', recordedAt: expect.any(Number) };
  expect((await state()).deaths).toEqual([{ ...first, id: expect.any(String), hitmen: expect.any(Array) }]);
  expect(await post('/api/admin/players/7/death', { pullerId: null })).toEqual({ status: 409, body: { error: 'Already dead', death: first } });
  expect(await post('/api/admin/players/9/death', {})).toEqual({ status: 400, body: { error: 'Pick who pulled them.' } });
});

it('Change puller, Returned, Undo Returned and Revive from the panel; a stale press is refused with the current state', async () => {
  const cookie = sessionCookie(await login('letmein'));
  const state = async () => (await app.request('/api/admin/state', { headers: { cookie } })).json();
  game = { participants: {}, roster: [{ id: '42', name: 'Ana L', chatId: 42 }, { id: '7', name: 'Sarah T', chatId: 7 }, { id: '9', name: 'Ben K', chatId: 9 }] };
  await post('/api/admin/start-round', { timeLimitMinutes: 45 });
  await post('/api/admin/players/7/death', { pullerId: '42' });
  const [death] = (await state()).deaths;
  outbound.length = 0;

  expect(await post(`/api/admin/deaths/${death.id}/puller`, { pullerId: '9' })).toEqual({ status: 200, body: { ok: true } });
  expect(outbound.map((m) => [m.playerId, m.text])).toEqual([
    ['42', "✅ Correction from HQ: Sarah T was not your Kill. You're back to 0."],
    ['9', "✅ Correction from HQ: Sarah T was yours after all. That's 1."],
  ]);
  expect((await state()).deaths).toMatchObject([{ id: death.id, puller: 'Ben K' }]);

  expect(await post('/api/admin/players/7/returned')).toEqual({ status: 200, body: { ok: true } });
  expect((await state()).roster.find((p: { id: string }) => p.id === '7')).toMatchObject({ state: 'waiting', returned: true });
  expect(await post('/api/admin/players/7/undo-returned')).toEqual({ status: 200, body: { ok: true } });
  expect(await post('/api/admin/players/7/undo-returned')).toEqual({ status: 409, body: { error: 'Not Returned and waiting: Sarah T is dead.' } });

  expect(await post('/api/admin/players/7/revive')).toEqual({ status: 200, body: { ok: true } });
  expect(await post('/api/admin/players/7/revive')).toEqual({ status: 409, body: { error: 'Not dead: Sarah T is waiting.' } });
  expect(await state()).toMatchObject({ deaths: [], roster: expect.arrayContaining([expect.objectContaining({ id: '9', state: 'alive' })]) });
  expect(game.participants['9'].kills).toBe(0);
});

it('Bonus Kill from the panel: the row shows the count with its bonus part; a non-integer amount is a 400, a refusal a 409', async () => {
  const cookie = sessionCookie(await login('letmein'));
  const state = async () => (await app.request('/api/admin/state', { headers: { cookie } })).json();
  game = { participants: {}, roster: [{ id: '42', name: 'Ana L', chatId: 42 }, { id: '7', name: 'Sarah T', chatId: 7 }] };
  expect(await post('/api/admin/players/42/bonus-kill', { amount: 2 })).toEqual({ status: 409, body: { error: 'Not offered: the Round is No Round.' } });
  await post('/api/admin/start-round', { timeLimitMinutes: 45 });
  await post('/api/admin/players/7/death', { pullerId: '42' });
  outbound.length = 0;

  expect(await post('/api/admin/players/42/bonus-kill', { amount: 2 })).toEqual({ status: 200, body: { ok: true } });
  expect(outbound.map((m) => [m.playerId, m.text])).toEqual([['42', "✅ HQ credits you 2 for the side job. That's 3. Keep going, 47."]]);
  expect((await state()).roster.find((p: { id: string }) => p.id === '42')).toMatchObject({ kills: 3, bonus: 2 });
  expect((await state()).roster.find((p: { id: string }) => p.id === '7')).toMatchObject({ state: 'dead', kills: 0, bonus: 0 });
  game = { ...game, roster: [...game.roster, { id: '9', name: 'Ben K', chatId: 9 }] }; // on the Roster, Not in this Round: no Save box
  const ben = (await state()).roster.find((p: { id: string }) => p.id === '9');
  expect(ben).toMatchObject({ state: 'waiting for the next Round' });
  expect(ben).not.toHaveProperty('kills');
  expect(ben).not.toHaveProperty('bonus');
  for (const body of [{}, { amount: '2' }, { amount: 1.5 }, undefined]) {
    expect(await post('/api/admin/players/42/bonus-kill', body)).toEqual({ status: 400, body: { error: 'Type a whole number.' } });
  }
  expect(await post('/api/admin/players/42/bonus-kill', { amount: -3 })).toEqual({ status: 409, body: { error: 'Only 2 Bonus Kills to take back.' } });
  expect(await post('/api/admin/players/42/bonus-kill', { amount: 11 })).toEqual({ status: 409, body: { error: 'A Bonus Kill is a whole number from −10 to 10, not 0.' } });
  expect(game.participants['42'].kills).toBe(3);
});

it('Battle Royale from the panel: refused with the reason on a bad setting, started with its settings; the last alive wins at Confirm result', async () => {
  const cookie = sessionCookie(await login('letmein'));
  const state = async () => (await app.request('/api/admin/state', { headers: { cookie } })).json();
  game = { participants: {}, roster: [{ id: '42', name: 'Ana L', chatId: 42 }, { id: '7', name: 'Sarah T', chatId: 7 }, { id: '8', name: 'Ben K', chatId: 8 }] };
  const settings = { zones: [{ name: 'Field', closesOnRotation: 3 }], arenaTriggerCount: 2, arenaName: 'Basketball Court' };

  expect(await post('/api/admin/start-round', { mode: 'Battle Royale', ...settings, zones: [{ name: '', closesOnRotation: 3 }] })).toEqual({
    status: 409,
    body: { error: 'Zone 1 needs a name.' },
  });
  expect(await post('/api/admin/start-round', { mode: 'Battle Royale', ...settings })).toEqual({ status: 200, body: { ok: true } });
  expect(game.round).toMatchObject({ mode: 'Battle Royale', settings });
  expect(game.config!.lastSettings).toEqual({ 'Battle Royale': { ...settings, rotationMinutes: 5 } });
  expect((await state()).controls).not.toContain('Returned');
  expect(await post('/api/admin/start-final-arena')).toEqual({ status: 200, body: { ok: true } });
  // Two living is at the trigger count of 2: the count trigger holds it, so neither Start nor Undo is offered.
  await post('/api/admin/players/8/death', { pullerId: null });
  expect((await state()).controls.filter((c: string) => c.includes('Final arena'))).toEqual([]);

  await post('/api/admin/players/7/death', { pullerId: null });
  expect(await state()).toMatchObject({ round: { state: 'Wrap-up' } });
  expect(await post('/api/admin/confirm-result')).toEqual({ status: 200, body: { ok: true } });
  expect((await state()).lastResult).toEqual({ winner: 'Ana L' });
});

it('Hold Zone, Close Zone early, Undo Start Final arena, Arena death and Rotation length each reach their own command, from one press', async () => {
  game = { participants: {}, roster: ['42', '7', '9'].map((id) => ({ id, name: `P${id}`, chatId: Number(id) })) };
  const before = game;
  expect((await post('/api/admin/start-round', { timeLimitMinutes: 30, rotationMinutes: 3 })).status).toBe(200);
  expect(game.round!.settings).toMatchObject({ rotationMinutes: 3 });
  game = before;
  const zones = [{ name: 'Field', closesOnRotation: 6 }, { name: 'Lake', closesOnRotation: 9 }];
  expect((await post('/api/admin/start-round', { mode: 'Battle Royale', zones, arenaTriggerCount: 2, arenaName: 'Court', rotationMinutes: 3 })).status).toBe(200);
  expect(game.round!.settings).toMatchObject({ rotationMinutes: 3 });
  const closings = () => game.round!.zones!.map((z) => z.closesOnRotation);
  const press = async (path: string) => expect(await post(`/api/admin/${path}`)).toEqual({ status: 200, body: { ok: true } });

  await press('hold-zone'); // this closure and every later one, by one
  expect(closings()).toEqual([7, 10]);
  await press('close-zone-early'); // this closure only, to two Rotations from now
  expect(closings()).toEqual([2, 10]);

  await press('start-final-arena');
  expect(game.round!.arenaRequestedAt).toEqual(expect.any(Number));
  await press('undo-start-final-arena');
  expect(game.round!.arenaRequestedAt).toBeNull();
  expect(closings()).toEqual([2, 10]);

  game = { ...game, round: { ...game.round!, state: 'Final arena' } };
  await press('players/7/arena-death');
  expect(Object.values(game.deaths!)).toEqual([expect.objectContaining({ playerId: '7', pullerId: null, source: 'arena' })]);
  expect(Object.values(game.participants).map((p) => p.kills)).toEqual([0, 0, 0]);
  expect((await post('/api/admin/players/7/arena-death')).status).toBe(409);
});

// The Portal: entry w1 with a personal link, nobody on the Roster.
const KEY = 'k'.repeat(22);
const ALREADY = "🕶 Someone already holds that file. See HQ and they'll sort it out.";
const DEAD_LINK = { error: 'This link no longer works. See HQ.' };
const SIGNED_OUT = { error: "You're signed out. See HQ for a new link.", botUsername: 'night_game_bot' };
function portalEntry(over: Partial<Entry> = {}) {
  for (const store of [entries, accounts, stored]) for (const id of Object.keys(store)) delete store[id];
  entries.w1 = { ...newEntry('Wes P'), portalKey: KEY, ...over };
  entries.w2 = newEntry('Zoe Q');
  game = { participants: {}, roster: [] };
  claims.length = 0;
}
// Every answer is checked: never cached, and never carrying the key.
const play = async (path: string, init: { cookie?: string; body?: unknown; raw?: string; headers?: Record<string, string> } = {}) => {
  const body = init.raw ?? (init.body === undefined ? undefined : JSON.stringify(init.body));
  const res = await app.request(`/api/play/${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { ...(init.cookie && { cookie: init.cookie }), ...init.headers }, body });
  expect(res.headers.get('cache-control')).toBe('no-store');
  const text = await res.clone().text();
  expect(text).not.toContain(KEY);
  return { status: res.status, body: res.headers.get('content-type')?.startsWith('application/json') ? JSON.parse(text) : text, res };
};
const signIn = (entryId: unknown = 'w1', key: unknown = KEY, headers = {}) => play('sign-in', { body: { entryId, key }, headers });
const COOKIE = `player=w1.${KEY}`;
// Joins with COOKIE; the cookie of the browser that joined, which holds the new key.
const joinWes = async () => sessionCookie((await play('join', { cookie: COOKIE, body: {} })).res);

it('portal-qr: a PNG of the personal link, the same key until a join or Ask again; refusals make no key', async () => {
  portalEntry({ portalKey: null });
  const cookie = sessionCookie(await login('letmein'));
  const qr = async (id: string, on = app) => {
    const res = await on.request(`/api/admin/namelist/${id}/portal-qr`, { headers: { cookie } });
    expect(res.headers.get('cache-control')).toBe('no-store');
    return res;
  };
  expect((await app.request('/api/admin/namelist/w1/portal-qr')).status).toBe(401);
  const unset = await qr('w1', createApp({ ...deps, publicBaseUrl: undefined }));
  expect([unset.status, await unset.json()]).toEqual([503, { error: expect.stringContaining('PUBLIC_BASE_URL') }]);
  expect(entries.w1.portalKey).toBeNull();
  expect((await qr('nope')).status).toBe(404);

  const png = async () => {
    const res = await qr('w1');
    expect([res.status, res.headers.get('content-type')]).toEqual([200, 'image/png']);
    return Buffer.from(await res.arrayBuffer());
  };
  const first = await png();
  const key = entries.w1.portalKey!;
  expect(key).toMatch(/^[\w-]{22}$/);
  expect(first).toEqual(qrPng(`https://game.example/play#join=w1.${key}`));
  expect(await png()).toEqual(first);
  await play('join', { cookie: `player=w1.${key}`, body: {} });
  const signInLink = await png(); // Show sign-in link, for the Portal player's own entry: the new key
  expect(entries.w1.portalKey).not.toBe(key);
  expect(signInLink).toEqual(qrPng(`https://game.example/play#join=w1.${entries.w1.portalKey}`));
  expect((await post('/api/admin/players/web-w1/ask-again')).status).toBe(200);
  expect(await png()).not.toEqual(signInLink);

  portalEntry({ portalKey: null, claimedBy: '7' });
  const held = await qr('w1');
  expect([held.status, await held.json()]).toEqual([409, { error: expect.any(String) }]);
  expect(entries.w1.portalKey).toBeNull();
});

it('sign-in: the right key sets the session cookie, Secure only behind https, and claims nothing', async () => {
  portalEntry();
  game.roster.push({ id: '42', name: 'Ana L', chatId: 42 }); // someone else has joined
  const plain = await signIn();
  expect([plain.status, plain.body]).toEqual([200, { ok: true }]);
  expect(plain.res.headers.get('set-cookie')).toBe(`${COOKIE}; Max-Age=2592000; Path=/; HttpOnly; SameSite=Strict`);
  expect((await signIn('w1', KEY, { 'x-forwarded-proto': 'https' })).res.headers.get('set-cookie')).toContain('; Secure');
  expect(entries.w1.claimedBy).toBeNull();
  expect(claims).toEqual([]);
  expect((await play('state', { cookie: COOKIE })).body).toEqual({ joined: false, entryId: 'w1', name: 'Wes P', photoAt: null });
});

it('sign-in: a wrong key, an entry with no key, an unknown entry and a malformed body are a 401 with no cookie and no flag', async () => {
  const refused = async (answer: ReturnType<typeof play>) => {
    const { status, body, res } = await answer;
    expect([status, body, res.headers.get('set-cookie')]).toEqual([401, DEAD_LINK, null]);
    expect(entries.w1.claimFlags).toEqual([]);
  };
  portalEntry({ claimedBy: '7' }); // held on Telegram: a wrong key still never flags
  for (const key of ['wrong', '', null, 42]) await refused(signIn('w1', key));
  await refused(signIn('nope'));
  for (const raw of ['not json', 'null', '[]', '']) await refused(play('sign-in', { raw }));
  for (const portalKey of [undefined, null, '']) {
    portalEntry({ portalKey });
    await refused(signIn('w1', ''));
    expect((await play('state', { cookie: 'player=w1.' })).status).toBe(401);
  }
});

it('a body over 1 KB is a 413 on every Portal route, before the session check', async () => {
  portalEntry();
  const raw = JSON.stringify({ entryId: 'w1', key: KEY, more: 'x'.repeat(1024) });
  for (const path of ['sign-in', 'join', 'code', 'scan']) {
    expect(await play(path, { raw })).toMatchObject({ status: 413, body: { error: expect.any(String) } });
    expect((await play(path, { raw, headers: { 'content-length': String(raw.length) } })).status).toBe(413);
  }
});

it("join claims the session's own entry whatever the body says; a second tap is a 200; signing in again neither claims nor flags", async () => {
  portalEntry();
  const { body, res } = await play('join', { cookie: COOKIE, body: { entryId: 'w2', userId: '7' }, headers: { 'x-forwarded-proto': 'https' } });
  expect(body).toEqual({ ok: true });
  const newKey = entries.w1.portalKey!;
  expect(res.headers.get('set-cookie')).toBe(`player=w1.${newKey}; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Strict`);
  const cookie = sessionCookie(res);
  expect(claims).toEqual([[{ userId: 'web-w1', chatId: null, telegramName: 'Portal', username: null }, 'w1', { key: KEY, newKey: expect.stringMatching(/^[\w-]{22}$/) }]]);
  expect(entries.w1.claimedBy).toBe('web-w1');
  expect((await play('state', { cookie })).body).toMatchObject({ joined: true, name: 'Wes P' });
  const again = await play('join', { cookie, body: {} });
  expect([again.status, again.res.headers.get('set-cookie'), entries.w1.portalKey]).toEqual([200, null, newKey]);
  expect(claims).toHaveLength(2);
  expect((await signIn('w1', newKey)).status).toBe(200);
  expect(claims).toHaveLength(2);
  vi.spyOn(players, 'claim').mockResolvedValueOnce({ result: 'badEntry' }); // the key was cleared, and the live cache trails
  expect(await play('join', { cookie, body: {} })).toMatchObject({ status: 401, body: DEAD_LINK });
  expect(entries.w1.claimFlags).toEqual([]);
});

it('an entry held by a Telegram account: sign-in is a 409 with one flag and no cookie; an older session gets no name and no photo', async () => {
  portalEntry({ claimedBy: '7' });
  stored.w1 = { jpeg: new Uint8Array([1]), takenAt: 1 };
  const { status, body, res } = await signIn();
  expect([status, body, res.headers.get('set-cookie')]).toEqual([409, { error: ALREADY }, null]);
  expect(entries.w1.claimFlags).toEqual([{ at: 1, telegramName: 'Portal', username: null }]);
  expect(await play('state', { cookie: COOKIE })).toMatchObject({ status: 409, body: { error: ALREADY } });
  expect((await play('photo/w1', { cookie: COOKIE })).status).toBe(404);
  expect(entries.w1.claimFlags).toHaveLength(1);
  expect(await play('join', { cookie: COOKIE, body: {} })).toMatchObject({ status: 409, body: { error: ALREADY } });
  expect(entries.w1.claimFlags).toHaveLength(2); // by the claim
});

it('Ask again ends the session: the old cookie is a 401 from state, join and photo', async () => {
  portalEntry();
  const cookie = await joinWes();
  const { portalKey } = entries.w1;
  expect((await post('/api/admin/players/web-w1/ask-again')).status).toBe(200);
  expect(await play('state', { cookie })).toMatchObject({ status: 401, body: SIGNED_OUT });
  expect((await play('join', { cookie, body: {} })).status).toBe(401);
  expect((await play('photo/w1', { cookie })).status).toBe(401);
  expect((await play('state')).status).toBe(401);
  expect((await signIn('w1', portalKey)).status).toBe(401);
});

it('a state request and a sign-in made before the live cache has loaded wait for it', async () => {
  portalEntry();
  const { w1 } = entries;
  delete entries.w1;
  const loaded = Promise.withResolvers<void>();
  ready = loaded.promise;
  const answers = Promise.all([play('state', { cookie: COOKIE }), signIn()]);
  await new Promise((resolve) => setTimeout(resolve, 20));
  entries.w1 = w1;
  loaded.resolve();
  expect((await answers).map((a) => a.status)).toEqual([200, 200]);
  ready = undefined;
});

it("photo: the player's own as a JPEG; another entry's, and an entry with none, are a 404", async () => {
  portalEntry();
  expect((await play('photo/w1', { cookie: COOKIE })).status).toBe(404);
  stored.w1 = { jpeg: new Uint8Array([0xff, 0xd8, 0xff]), takenAt: 1 };
  stored.w2 = stored.w1;
  const { status, res } = await play('photo/w1', { cookie: COOKIE });
  expect([status, res.headers.get('content-type')]).toEqual([200, 'image/jpeg']);
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(stored.w1.jpeg);
  expect((await play('photo/w2', { cookie: COOKIE })).status).toBe(404);
});

// Wes on the Portal, hunting Zoe and hunted by Sarah, all three with photos.
async function wesInPlay() {
  portalEntry();
  await joinWes();
  entries.w1 = { ...entries.w1, portalKey: KEY }; // so COOKIE is their session
  entries.e7 = newEntry('Sarah T');
  for (const id of ['w1', 'w2', 'e7']) await photos.save(id, new Uint8Array([0xff, 0xd8, 0xff, id.charCodeAt(1)]));
  game.roster.push({ id: '8', name: 'Zoe Q', chatId: 8, entryId: 'w2' }, { id: '7', name: 'Sarah T', chatId: 7, entryId: 'e7' });
  const now = Date.now();
  const alive = { state: 'alive' as const, kills: 0, recentHitmen: [] };
  game = {
    ...game,
    config: { currentRoundId: 'r1' },
    round: { mode: 'Deathmatch', settings: { timeLimitMinutes: 45 }, state: 'In play', startedAt: now, endsAt: now + 45 * 60_000, anchorAt: now, anchorRotation: 0, currentRotation: 0, ring: ['web-w1', '8', '7'] },
    participants: { 'web-w1': alive, '8': alive, '7': alive },
  };
}

it('state of a joined player is their view, with their Target and messages', async () => {
  await wesInPlay();
  portalMessages = { 'web-w1': { messages: [{ at: 1, text: 'Welcome' }] } };
  vi.useFakeTimers({ toFake: ['Date'] });
  const { status, body } = await play('state', { cookie: COOKIE }); // play checks no-store and the key
  expect([status, body]).toEqual([200, { joined: true, ...playerView(cache.state(), 'web-w1', Date.now()) }]);
  expect(body).toMatchObject({ name: 'Wes P', status: 'In play', target: { name: 'Zoe Q', entryId: 'w2', photoAt: entries.w2.photoAt }, messages: [{ at: 1, text: 'Welcome' }] });
  expect(JSON.stringify(body)).not.toContain('portalKey');
  portalMessages = {};
});

it("photo: the Target's at this moment and the player's own; never their Hitman's or an old Target's", async () => {
  await wesInPlay();
  const statuses = () => Promise.all(['w1', 'w2', 'e7', 'nope'].map(async (id) => (await play(`photo/${id}`, { cookie: COOKIE })).status));
  expect(await statuses()).toEqual([200, 200, 404, 404]);
  expect(new Uint8Array(await (await play('photo/w2', { cookie: COOKIE })).res.arrayBuffer())).toEqual(stored.w2.jpeg);
  const playing = game.round!;
  game = { ...game, round: { ...playing, ring: ['web-w1', '7', '8'] } };
  expect(await statuses()).toEqual([200, 404, 200, 404]);
  game = { ...game, round: { ...playing, state: 'Paused', pausedFrom: 'In play', pausedAt: Date.now() } as Round };
  expect(await statuses()).toEqual([200, 404, 404, 404]);
});

it('code: the caption, the QR code of the link and its end, 2 minutes after the mint', async () => {
  await wesInPlay();
  outbound.length = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  const { status, body } = await play('code', { cookie: COOKIE, body: {} });
  expect(outbound).toEqual([expect.objectContaining({ playerId: 'web-w1', chatId: null, qr: expect.stringMatching(/^https:\/\/t\.me\/night_game_bot\?start=[\w-]{22}$/) })]);
  expect([status, body]).toEqual([200, { caption: outbound[0].text, qr: expect.stringMatching(/^data:image\/png;base64,/), expiresAt: Date.now() + 2 * 60_000 }]);
  expect(Buffer.from(body.qr.split(',')[1], 'base64')).toEqual(qrPng(outbound[0].qr!));
});

it("code: the Portal's link when the Hitman is on the Portal", async () => {
  await wesInPlay();
  game = { ...game, roster: game.roster.map((p) => (p.id === '7' ? { ...p, chatId: null } : p)) };
  outbound.length = 0;
  expect((await play('code', { cookie: COOKIE, body: {} })).body).toHaveProperty('qr');
  expect(outbound[0].qr).toMatch(/^https:\/\/game\.example\/play#scan=[\w-]{22}$/);
});

it('code: a refusal is a 200 with its text, empty when not joined; no session is a 401 and runs no command', async () => {
  await wesInPlay();
  outbound.length = 0;
  const code = async (cookie?: string) => {
    const { status, body } = await play('code', { cookie, body: {} });
    return [status, body];
  };
  botUsername = undefined;
  expect(await code(COOKIE)).toEqual([200, { refusal: "🕶 I can't make your code just yet. Try again in a minute, or go to HQ." }]);
  botUsername = 'night_game_bot';
  game = { ...game, round: undefined };
  expect(await code(COOKIE)).toEqual([200, { refusal: "🕶 No Round is running. You're on the books as Wes P." }]);
  game = { ...game, roster: [] };
  expect(await code(COOKIE)).toEqual([200, { refusal: '' }]);

  const run = vi.spyOn(rounds, 'runCommand');
  expect(await code()).toEqual([401, SIGNED_OUT]);
  entries.w1 = { ...entries.w1, portalKey: null };
  expect(await code(COOKIE)).toEqual([401, SIGNED_OUT]);
  expect(run).not.toHaveBeenCalled();
  run.mockRestore();
  expect(outbound).toEqual([]);
});

// Mints owner's code in the game of wesInPlay, for whoever hunts them, and empties outbound.
async function codeOf(owner: string) {
  const token = owner.repeat(22);
  await rounds.runCommand((g) => showMyCode(g, owner, token, Date.now(), 'night_game_bot', 'https://game.example'));
  outbound.length = 0;
  return token;
}
const scanned = async (body: unknown, cookie: string | undefined = COOKIE) => {
  const answer = await play('scan', { cookie, body });
  return [answer.status, answer.body];
};
const DEAD_CODE = '❌ That code is dead. Have your target show a fresh one.';

it('scan: the Kill line alone in the answer, the inherited Target sent as a message, the death for the owner; the same scan again is on the record and counts once', async () => {
  await wesInPlay();
  const token = await codeOf('8');
  expect(await scanned({ token })).toEqual([200, { messages: ["✅ Zoe Q is down. Well done, 47. That's 1."] }]);
  expect(outbound.filter((m) => m.playerId === 'web-w1').map((m) => [m.chatId, m.text])).toEqual([[null, "✅ Zoe Q is down. Well done, 47. That's 1."], [null, '🎯 New Target\nSarah T']]);
  expect(outbound.filter((m) => m.playerId !== 'web-w1')).toEqual([expect.objectContaining({ playerId: '8', chatId: 8, text: expect.stringContaining("You're down, 47.") })]);
  expect(game.participants['web-w1'].kills).toBe(1);

  outbound.length = 0;
  expect(await scanned({ token })).toEqual([200, { messages: ['✅ That one is already on the record, 47.'] }]);
  expect(outbound.filter((m) => m.playerId !== 'web-w1')).toEqual([]);
  expect(game.participants['web-w1'].kills).toBe(1);
});

it("scan: a bystander gets only their own line, a player's own code both; an unknown or malformed token is dead; no token is a 400", async () => {
  await wesInPlay();
  expect(await scanned({ token: await codeOf('7') })).toEqual([200, { messages: [expect.stringMatching(/^❌ No Kill\. Sarah T is a non-target\./)] }]);
  expect(outbound.map((m) => m.playerId)).toEqual(['web-w1', '7']);
  expect(await scanned({ token: await codeOf('web-w1') })).toEqual([200, { messages: outbound.map((m) => m.text) }]);
  expect(outbound).toHaveLength(2);
  for (const token of ['x'.repeat(22), 'no/such', '']) expect(await scanned({ token })).toEqual([200, { messages: [DEAD_CODE] }]);
  const run = vi.spyOn(rounds, 'runCommand');
  for (const body of [{}, { token: 42 }, null]) expect(await scanned(body)).toEqual([400, { error: expect.any(String) }]);
  expect(run).not.toHaveBeenCalled();
  run.mockRestore();
});

it("scan: no session is a 401 with the bot's username, null when not known, and records nothing", async () => {
  await wesInPlay();
  const token = await codeOf('8');
  expect(await scanned({ token }, '')).toEqual([401, SIGNED_OUT]);
  entries.w1 = { ...entries.w1, portalKey: null };
  expect(await scanned({ token })).toEqual([401, SIGNED_OUT]);
  botUsername = undefined;
  expect(await scanned({ token })).toEqual([401, { ...SIGNED_OUT, botUsername: null }]);
  botUsername = 'night_game_bot';
  expect(codes[token].state).toBe('live');
  expect(outbound).toEqual([]);
});

it("portal: true is on a Portal player's Roster row only", async () => {
  portalEntry();
  await play('join', { cookie: COOKIE, body: {} });
  accounts['7'] = { ...accounts['web-w1'], chatId: 7, entryId: 'e7', name: 'Sarah T', telegramName: 'Sarah Tan', username: 'saraht' };
  game.roster.push({ id: '7', name: 'Sarah T', chatId: 7, entryId: 'e7' });
  const cookie = sessionCookie(await login('letmein'));
  const [wes, sarah] = (await (await app.request('/api/admin/state', { headers: { cookie } })).json()).roster;
  expect(wes).toMatchObject({ id: 'web-w1', telegramName: 'Portal', username: null, portal: true });
  expect(sarah).toMatchObject({ id: '7', telegramName: 'Sarah Tan', username: 'saraht' });
  expect(sarah).not.toHaveProperty('portal');
});

it('no answer carries a portalKey; portal: true is on a Portal player\'s entry only', async () => {
  portalEntry();
  const cookie = await joinWes(); // play checks each Portal answer for the old key
  const joinedKey = entries.w1.portalKey!;
  for (const path of ['state', 'code']) expect(await (await play(path, { cookie, body: path === 'code' ? {} : undefined })).res.text()).not.toContain(joinedKey);
  entries.w2 = { ...entries.w2, portalKey: 'z'.repeat(22) };
  entries.e7 = { ...newEntry('Sarah T'), claimedBy: '7', portalKey: 's'.repeat(22) };
  accounts['7'] = { ...accounts['web-w1'], chatId: 7, entryId: 'e7', name: 'Sarah T', telegramName: 'Sarah Tan' };
  const headers = { cookie: sessionCookie(await login('letmein')), 'content-type': 'application/json' };
  const raw = async (path: string, body?: unknown) => {
    const text = await (await app.request(path, body === undefined ? { headers } : { method: 'POST', headers, body: JSON.stringify(body) })).text();
    for (const key of [KEY, joinedKey, 'z'.repeat(22), 's'.repeat(22), 'portalKey']) expect(text).not.toContain(key);
    return text;
  };
  const listed = JSON.parse(await raw('/api/admin/state')).namelist as { id: string; portal?: boolean }[];
  expect(listed.map((e) => [e.id, e.portal])).toEqual([['w1', true], ['w2', undefined], ['e7', undefined]]);
  await raw('/api/board');
  await raw('/api/admin/namelist', { name: 'New One' });
  await raw('/api/admin/namelist/w1/name', { name: 'Wes Q' });
  await raw('/api/admin/namelist/w1/flags/dismiss', { at: 1 });
  await raw('/api/admin/players/web-w1/ask-again', {});
});

it('refuses a login body over 1 KB', async () => {
  expect((await login('x'.repeat(1024))).status).toBe(413);
  expect((await login('letmein')).status).toBe(200);
});

it('two browsers on one link: once one joins, the other is a 401 on every route and the old link is dead', async () => {
  portalEntry();
  await photos.save('w1', new Uint8Array([0xff, 0xd8, 0xff]));
  const [mine, other] = [sessionCookie((await signIn()).res), sessionCookie((await signIn()).res)];
  const cookie = sessionCookie((await play('join', { cookie: mine, body: {} })).res);
  const statuses = async (cookie: string) =>
    Promise.all([play('state', { cookie }), play('scan', { cookie, body: { token: 'x' } }), play('photo/w1', { cookie })]).then((all) => all.map((a) => a.status));
  expect(await statuses(other)).toEqual([401, 401, 401]);
  for (const path of ['code', 'join']) expect((await play(path, { cookie: other, body: {} })).status).toBe(401);
  expect((await signIn()).status).toBe(401);
  expect(await statuses(cookie)).toEqual([200, 200, 200]);
  expect((await play('code', { cookie, body: {} })).status).toBe(200);
});

it('code and scan: one at a time for each player, a 429 meanwhile; the next works, also after a failure', async () => {
  await wesInPlay();
  entries.w2 = { ...entries.w2, portalKey: 'z'.repeat(22) };
  vi.spyOn(console, 'error').mockImplementation(() => {}); // the failure's stack
  const run = vi.spyOn(rounds, 'runCommand');
  const code = (cookie = COOKIE) => play('code', { cookie, body: {} });
  for (const fails of [false, true]) {
    const running = Promise.withResolvers<{ refusal: string }>();
    run.mockReturnValueOnce(running.promise);
    const first = code();
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(await code()).toMatchObject({ status: 429, body: { error: expect.any(String) } });
    expect((await play('scan', { cookie: COOKIE, body: { token: 'x' } })).status).toBe(429);
    expect(run).toHaveBeenCalledTimes(1);
    expect((await code(`player=w2.${'z'.repeat(22)}`)).status).toBe(200); // another player is not held up
    if (fails) running.reject(new Error('unavailable'));
    else running.resolve({ refusal: 'no' });
    expect((await first).status).toBe(fails ? 500 : 200);
    expect((await code()).status).toBe(200);
    run.mockClear();
  }
  vi.restoreAllMocks();
});
