import { createHash, timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import { getSignedCookie, setSignedCookie } from 'hono/cookie';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Firestore } from '@google-cloud/firestore';
import { readConfigCurrent } from '../store/config.ts';

const SESSION_SECONDS = 24 * 60 * 60;
const sha256 = (text: string) => createHash('sha256').update(text).digest();

export function createApp({ adminPasscode, db }: { adminPasscode: string; db: Firestore }) {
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
  app.get('/api/admin/state', (c) => c.json({}));

  app.get('/health', async (c) => {
    await readConfigCurrent(db);
    return c.json({ ok: true });
  });

  app.get('/admin', serveStatic({ path: 'dist/web/admin.html' }));
  app.get('/board', serveStatic({ path: 'dist/web/board.html' }));
  app.use('/assets/*', serveStatic({ root: 'dist/web' }));

  return app;
}
