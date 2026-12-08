import { afterEach, expect, it, vi } from 'vitest';
import type { Firestore } from '@google-cloud/firestore';
import { createApp } from './app.ts';
import { checkName } from '../store/players.ts';
import type { Players } from '../store/players.ts';

// No Firestore needed for these routes; the Roster comes from a stand-in.
const roster = [{ id: '42', name: 'Ana L' }];
const onRoster = [
  { id: '42', chatId: 42, name: 'Ana L', nameKey: 'anal', onRoster: true, joinState: 'joined' as const },
  { id: '7', chatId: 7, name: 'Sarah T', nameKey: 'saraht', onRoster: true, joinState: 'joined' as const },
];
const players = {
  roster: async () => roster,
  rename: async (id, typed) => (onRoster.some((p) => p.id === id) ? checkName(id, typed, onRoster) : { result: 'ignored' }),
  askAgain: async (id) => onRoster.find((p) => p.id === id)?.chatId,
} as Players;
const sent: [number, string][] = [];
const app = createApp({ adminPasscode: 'letmein', db: {} as Firestore, players, send: async (...m) => sent.push(m) });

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
  expect(await (await app.request('/api/admin/state', { headers: { cookie } })).json()).toEqual({ roster });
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

it("Rename to another player's name in another case and spacing is refused, naming the holder; nobody is messaged", async () => {
  sent.length = 0;
  expect(await post('/api/admin/players/42/rename', { name: ' sarah   T' })).toEqual({ status: 409, body: { error: 'Sarah T already has that name.' } });
  expect(await post('/api/admin/players/42/rename', { name: '  ' })).toEqual({ status: 400, body: { error: 'Type a name.' } });
  expect(await post('/api/admin/players/99/rename', { name: 'Bo K' })).toEqual({ status: 404, body: { error: 'Not on the Roster.' } });
  expect(await post('/api/admin/players/42/rename', { name: 'ana l' })).toEqual({ status: 200, body: { ok: true } });
  expect(sent).toEqual([]);
});

it('Ask again sends that player the Ask again message, word for word, and nobody else', async () => {
  sent.length = 0;
  expect(await post('/api/admin/players/42/ask-again')).toEqual({ status: 200, body: { ok: true } });
  expect(sent).toEqual([[42, "🕶 HQ can't read your file. Give me your name again: first name and surname initial."]]);
  expect((await post('/api/admin/players/99/ask-again')).status).toBe(404);
  expect(sent).toHaveLength(1);
});

it('Rename and Ask again need a session', async () => {
  expect((await app.request('/api/admin/players/42/ask-again', { method: 'POST' })).status).toBe(401);
  expect((await app.request('/api/admin/players/42/rename', { method: 'POST' })).status).toBe(401);
});
