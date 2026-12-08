import { createHash, timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import { getSignedCookie, setSignedCookie } from 'hono/cookie';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Firestore } from '@google-cloud/firestore';
import { readConfigCurrent } from '../store/config.ts';
import type { Players } from '../store/players.ts';
import { askAgain } from '../bot/messages.ts';
import type { Rounds } from '../store/rounds.ts';
import { startDeathmatch } from '../engine/round.ts';
import { countdownEnd } from '../engine/clock.ts';
import { availableControls } from '../engine/controls.ts';
import { panelState } from '../engine/phase.ts';

const SESSION_SECONDS = 24 * 60 * 60;
const sha256 = (text: string) => createHash('sha256').update(text).digest();

type Send = (chatId: number, text: string) => Promise<unknown>;

export function createApp({
  adminPasscode,
  db,
  players,
  send,
  rounds,
}: {
  adminPasscode: string;
  db: Firestore;
  players: Players;
  send: Send;
  rounds: Rounds;
}) {
  const app = new Hono();

  app.post('/api/login', async (c) => {
    const { passcode } = await c.req.json().catch(() => ({}));
    if (typeof passcode !== 'string' || !timingSafeEqual(sha256(passcode), sha256(adminPasscode))) {
      return c.json({ error: 'Wrong passcode' }, 401);
    }
    // The cookie holds its expiry, signed with the passcode: survives restarts, and a new passcode ends every session.
    await setSignedCookie(c, 'session', String(Date.now() + SESSION_SECONDS * 1000), adminPasscode, {
      httpOnly: true,
      sameSite: 'Strict',
      path: '/',
      maxAge: SESSION_SECONDS,
      secure: c.req.header('x-forwarded-proto') === 'https',
    });
    return c.json({ ok: true });
  });

  app.use('/api/admin/*', async (c, next) => {
    const expiresAt = await getSignedCookie(c, adminPasscode, 'session');
    if (!expiresAt || Number(expiresAt) <= Date.now()) return c.json({ error: 'Not signed in' }, 401);
    await next();
  });
  // What the admin panel shows. shortcut: reads Firestore on every poll; ticket 25's listener cache replaces it.
  app.get('/api/admin/state', async (c) => {
    const [roster, { round, participants, config }] = await Promise.all([players.roster(), rounds.current()]);
    const live = round?.state === 'Ended' ? undefined : round;
    const state = panelState(live ?? null);
    const clockRuns = live?.state === 'In play' || live?.state === 'Safe period';
    return c.json({
      roster: roster.map((p) => ({ ...p, state: live && participants[p.id]?.state })),
      round: live && {
        mode: live.mode,
        state,
        currentRotation: live.currentRotation,
        nextRotationAt: clockRuns ? countdownEnd(live) : null,
        endsAt: live.endsAt,
      },
      controls: Object.keys(availableControls(state, live?.mode ?? 'Deathmatch', { arenaPending: false, returnedRotationFired: false })),
      lastSettings: config?.lastSettings ?? {},
    });
  });

  app.post('/api/admin/start-round', async (c) => {
    const { timeLimitMinutes } = await c.req.json().catch(() => ({}));
    const outcome = await rounds.runCommand((game) => startDeathmatch(game, { timeLimitMinutes }, Date.now(), Math.random));
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  // Rename: refused for an empty name or another Roster player's name; messages nobody.
  app.post('/api/admin/players/:id/rename', async (c) => {
    const { name } = await c.req.json().catch(() => ({}));
    const check = await players.rename(c.req.param('id'), typeof name === 'string' ? name : '');
    if (check.result === 'ignored') return c.json({ error: 'Not on the Roster.' }, 404);
    if (check.result === 'empty') return c.json({ error: 'Type a name.' }, 400);
    if (check.result === 'taken') return c.json({ error: `${check.holder} already has that name.` }, 409);
    return c.json({ ok: true });
  });

  app.post('/api/admin/players/:id/ask-again', async (c) => {
    const chatId = await players.askAgain(c.req.param('id'));
    if (chatId === undefined) return c.json({ error: 'Not on the Roster.' }, 404);
    await send(chatId, askAgain());
    return c.json({ ok: true });
  });

  app.get('/health', async (c) => {
    await readConfigCurrent(db);
    return c.json({ ok: true });
  });

  app.get('/admin', serveStatic({ path: 'dist/web/admin.html' }));
  app.get('/board', serveStatic({ path: 'dist/web/board.html' }));
  app.use('/assets/*', serveStatic({ root: 'dist/web' }));

  return app;
}
