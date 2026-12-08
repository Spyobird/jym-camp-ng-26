import { afterEach, expect, it, vi } from 'vitest';
import type { Firestore } from '@google-cloud/firestore';
import { createApp } from './app.ts';
import type { Players } from '../store/players.ts';

// No Firestore needed for these routes; the Roster comes from a stand-in.
const roster = [{ id: '42', name: 'Ana L' }];
const app = createApp({ adminPasscode: 'letmein', db: {} as Firestore, players: { roster: async () => roster } as Players });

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
