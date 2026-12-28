import { createHash, timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import type { Context, Next } from 'hono';
import { getCookie, getSignedCookie, setCookie, setSignedCookie } from 'hono/cookie';
import { bodyLimit } from 'hono/body-limit';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Firestore } from '@google-cloud/firestore';
import { readConfigCurrent } from '../store/config.ts';
import { heldOnTelegram, MAX_NAME, portalPlayerId } from '../store/namelist.ts';
import type { NameCheck, Namelist } from '../store/namelist.ts';
import type { Photos } from '../store/photos.ts';
import type { Account, Players } from '../store/players.ts';
import type { Rounds } from '../store/rounds.ts';
import type { Live } from '../store/live.ts';
import { boardView } from '../engine/board.ts';
import { playerView } from '../engine/playerView.ts';
import { showMyCode } from '../engine/code.ts';
import { CODE_LIFETIME_MS, scan } from '../engine/scan.ts';
import { startDeathmatch } from '../engine/round.ts';
import { confirmResult, enterWrapUp } from '../engine/wrapUp.ts';
import { enterDeath, recentHitmenOf } from '../engine/hqEntry.ts';
import { deathKillsOf } from '../engine/death.ts';
import { arenaDeath } from '../engine/finalArena.ts';
import { bonusKill, changePuller, markReturned, undoReturned } from '../engine/corrections.ts';
import { reviveAndReopen, startBattleRoyale } from '../engine/battleRoyale.ts';
import type { Death } from '../engine/round.ts';
import { pause, resume } from '../engine/pause.ts';
import { removePlayer } from '../engine/roster.ts';
import { broadcast } from '../engine/broadcast.ts';
import { closeZoneEarly, holdZone } from '../engine/zones.ts';
import { startFinalArena, undoStartFinalArena } from '../engine/safePeriod.ts';
import { countdownEnd } from '../engine/clock.ts';
import { availableControls } from '../engine/controls.ts';
import { countTriggerHolds } from '../engine/living.ts';
import { panelState } from '../engine/phase.ts';
import { newToken } from '../bot/bot.ts';
import { alreadyClaimed } from '../bot/messages.ts';
import { qrPng } from '../bot/qr.ts';

const SESSION_SECONDS = 24 * 60 * 60;
const MAX_PHOTO_BYTES = 700 * 1024; // the desk page sends 800 px at quality 0.8, typically under 150 KB
const PLAYER_SESSION_SECONDS = 30 * 24 * 60 * 60;
const MAX_PLAY_BYTES = 1024; // a sign-in body is about 60 bytes
const sha256 = (text: string) => createHash('sha256').update(text).digest();

// A death as the HQ desk shows it; puller is null for "no Kill".
const deathView = (names: Record<string, string>, d: Death) => ({
  playerId: d.playerId,
  name: names[d.playerId] ?? '',
  puller: d.pullerId === null ? null : (names[d.pullerId] ?? ''),
  source: d.source,
  recordedAt: d.recordedAt,
});

// Who claims an entry on the Portal.
const portalAccount = (entryId: string): Account => ({ userId: portalPlayerId(entryId), chatId: null, telegramName: 'Portal', username: null });

// A Namelist name check as an answer: 400 empty or too long, 409 another entry's name.
const nameAnswer = (check: NameCheck) =>
  check.result === 'empty'
    ? { body: { error: 'Type a name.' }, status: 400 as const }
    : check.result === 'tooLong'
      ? { body: { error: `Keep the name to ${MAX_NAME} characters.` }, status: 400 as const }
      : check.result === 'taken'
        ? { body: { error: `${check.holder} already has that name.` }, status: 409 as const }
        : { body: { ok: true }, status: 200 as const };

export function createApp({
  adminPasscode,
  db,
  namelist,
  players,
  photos,
  rounds,
  cache,
  botUsername,
  publicBaseUrl,
}: {
  adminPasscode: string;
  db: Firestore;
  namelist: Namelist;
  players: Players;
  photos: Photos;
  rounds: Rounds;
  cache: Live;
  botUsername: () => string | undefined; // undefined until the boot's getMe succeeds
  publicBaseUrl: string | undefined; // for the Portal's links
}) {
  const app = new Hono();

  app.post('/api/login', bodyLimit({ maxSize: 1024, onError: (c) => c.json({ error: 'That is too much to read.' }, 413) }), async (c) => {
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
  // What the admin panel shows, from the listener cache: no Firestore read per poll.
  app.get('/api/admin/state', (c) => {
    const game = cache.state();
    const { roster, round, participants, config, names, deaths, players, namelist: entries } = game;
    const live = round?.state === 'Ended' ? undefined : round;
    const state = panelState(live ?? null);
    const clockRuns = live?.state === 'In play' || live?.state === 'Safe period';
    // The "Who pulled them?" choices for a player.
    const hitmen = (id: string) => recentHitmenOf(game, id).map((e) => ({ id: e.hitmanId, name: names[e.hitmanId] ?? '', rotation: e.rotation }));
    return c.json({
      // photoAt and the Telegram account sit beside the Namelist name, so a wrong claim shows at a glance.
      roster: roster.map(({ id, name, entryId }) => ({
        id,
        name,
        entryId,
        photoAt: (entryId && entries[entryId]?.photoAt) ?? null,
        telegramName: players[id]?.telegramName,
        username: players[id]?.username,
        portal: players[id]?.chatId === null || undefined, // a Portal player
        // A Roster player with no participant, or a removed one, is Not in this Round.
        state: live && (participants[id] && participants[id].state !== 'removed' ? participants[id].state : 'waiting for the next Round'),
        // The "Who pulled them?" choices, for a player who can be entered dead.
        hitmen: live && participants[id]?.state === 'alive' ? hitmen(id) : undefined,
        returned: live && participants[id]?.state === 'waiting' && participants[id].returnedAt != null, // Deathmatch: Returned, not yet in the ring
        // A player in this Round: their Kill count and its Bonus Kills part.
        kills: live && participants[id] && participants[id].state !== 'removed' ? participants[id].kills : undefined,
        // Participants and deaths come from separate live listeners, so for a moment the deaths can run ahead of the count.
        bonus: live && participants[id] && participants[id].state !== 'removed' ? Math.max(0, participants[id].kills - deathKillsOf(game, id)) : undefined,
      })),
      // newest first, each with the Change puller choices
      deaths: live ? Object.entries(deaths).sort(([, a], [, b]) => b.recordedAt - a.recordedAt).map(([id, d]) => ({ id, ...deathView(names, d), hitmen: hitmen(d.playerId) })) : [],
      round: live && {
        mode: live.mode,
        state,
        currentRotation: live.currentRotation,
        nextRotationAt: clockRuns ? countdownEnd(live) : null,
        endsAt: live.endsAt,
        pausedAt: live.pausedAt ?? null, // the Deathmatch time left stays at endsAt - pausedAt while Paused
        zones: live.zones, // Battle Royale: each Zone's closing Rotation and the Rotations it was warned and closed on
      },
      controls: Object.keys(
        availableControls(state, live?.mode ?? 'Deathmatch', { arenaPending: live?.arenaRequestedAt != null, countHolds: !!live && countTriggerHolds(live, participants) }),
      ),
      lastSettings: config?.lastSettings ?? {},
      // until the next Start: the Deathmatch ranking, or the Battle Royale winner's name (null: no winner)
      lastResult: round?.state !== 'Ended' || !round.result ? undefined : Array.isArray(round.result) ? round.result : { winner: round.result.winnerId && (names[round.result.winnerId] ?? '') },
      // account: the claiming Telegram account, null for not joined; portal: true when that is a Portal player.
      // flags: refused claims not yet dismissed. Never the portalKey, which is a credential.
      namelist: Object.entries(entries).map(([id, e]) => ({
        id,
        name: e.name,
        photoAt: e.photoAt ?? null,
        account: e.claimedBy ? { telegramName: players[e.claimedBy]?.telegramName ?? '', username: players[e.claimedBy]?.username ?? null } : null,
        portal: (e.claimedBy && players[e.claimedBy]?.chatId === null) || undefined,
        flags: e.claimFlags ?? [],
      })),
    });
  });

  // Import Namelist: the body is the CSV text. Answers how many entries were added and the skipped rows.
  app.post('/api/admin/namelist/import', async (c) => {
    const plan = await namelist.importCsv(await c.req.text());
    return 'refusal' in plan ? c.json({ error: plan.refusal }, 400) : c.json({ added: plan.added.length, skipped: plan.skipped });
  });

  app.post('/api/admin/namelist', async (c) => {
    const { name } = await c.req.json().catch(() => ({}));
    const { body, status } = nameAnswer(await namelist.add(typeof name === 'string' ? name : ''));
    return c.json(body, status);
  });

  // Edit name: messages nobody.
  app.post('/api/admin/namelist/:id/name', async (c) => {
    const { name } = await c.req.json().catch(() => ({}));
    const check = await namelist.editName(c.req.param('id'), typeof name === 'string' ? name : '');
    if (check.result === 'unknown') return c.json({ error: 'No such Namelist entry.' }, 404);
    const { body, status } = nameAnswer(check);
    return c.json(body, status);
  });

  // Dismiss flag: { at } names the flag. Ask again and Remove never clear flags.
  app.post('/api/admin/namelist/:id/flags/dismiss', async (c) => {
    const { at } = await c.req.json().catch(() => ({}));
    if (typeof at !== 'number') return c.json({ error: 'Which flag?' }, 400);
    return (await namelist.dismissFlag(c.req.param('id'), at)) ? c.json({ ok: true }) : c.json({ error: 'No such Namelist entry.' }, 404);
  });

  // Take photo: the body is the shrunk JPEG. A retake replaces it; nobody is messaged.
  app.post(
    '/api/admin/namelist/:id/photo',
    bodyLimit({ maxSize: MAX_PHOTO_BYTES, onError: (c) => c.json({ error: 'The photo is over 700 KB.' }, 413) }),
    async (c) => {
      const jpeg = new Uint8Array(await c.req.arrayBuffer());
      if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || jpeg[2] !== 0xff) return c.json({ error: 'The photo is not a JPEG.' }, 400);
      const photoAt = await photos.save(c.req.param('id'), jpeg);
      return photoAt === undefined ? c.json({ error: 'No such Namelist entry.' }, 404) : c.json({ photoAt });
    },
  );

  // The panel asks with ?t=<photoAt>, which changes on a retake, so the browser may keep each URL's photo for good.
  app.get('/api/admin/namelist/:id/photo', async (c) => {
    const photo = await photos.get(c.req.param('id'));
    if (!photo) return c.json({ error: 'No photo.' }, 404);
    return c.body(new Uint8Array(photo.jpeg), 200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable' });
  });

  // The entry's join link as a QR code, for the desk page. The link never expires and is not secret.
  app.get('/api/admin/namelist/:id/join-qr', (c) => {
    const id = c.req.param('id');
    if (!cache.state().namelist[id]) return c.json({ error: 'No such Namelist entry.' }, 404);
    const username = botUsername();
    if (!username) return c.json({ error: 'The bot is not connected yet. Try again in a minute.' }, 503);
    return c.body(new Uint8Array(qrPng(`https://t.me/${username}?start=join_${id}`)), 200, { 'content-type': 'image/png' });
  });

  // The entry's personal link as a QR code: a credential that signs in as this player, so never cached. Makes the key if there is none.
  app.get('/api/admin/namelist/:id/portal-qr', async (c) => {
    c.header('cache-control', 'no-store');
    if (!publicBaseUrl) return c.json({ error: 'Portal links are off: PUBLIC_BASE_URL is not set on the service.' }, 503);
    const id = c.req.param('id');
    const answer = await namelist.portalKey(id, newToken());
    if (answer.result === 'unknown') return c.json({ error: 'No such Namelist entry.' }, 404);
    if (answer.result === 'held') return c.json({ error: 'Already joined on Telegram. Ask again first, then show the Portal link.' }, 409);
    return c.body(new Uint8Array(qrPng(`${publicBaseUrl}/play#join=${id}.${answer.key}`)), 200, { 'content-type': 'image/png' });
  });

  app.post('/api/admin/start-round', async (c) => {
    // Deathmatch { timeLimitMinutes, topRingSize, topRingSplitAt } (Top ring 10 from 20 players when omitted), or
    // { mode: 'Battle Royale', zones, arenaTriggerCount, arenaName }; both with rotationMinutes.
    const { mode, timeLimitMinutes, rotationMinutes, topRingSize = 10, topRingSplitAt = 20, zones, arenaTriggerCount, arenaName } = await c.req.json().catch(() => ({}));
    const outcome = await rounds.runCommand((game) =>
      mode === 'Battle Royale'
        ? startBattleRoyale(game, { zones, arenaTriggerCount, arenaName, rotationMinutes }, Date.now(), Math.random)
        : startDeathmatch(game, { timeLimitMinutes, rotationMinutes, topRingSize, topRingSplitAt }, Date.now(), Math.random),
    );
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  app.post('/api/admin/end-round-now', async (c) => {
    const outcome = await rounds.runCommand((game) => enterWrapUp(game, 'end Round now', Date.now()));
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  app.post('/api/admin/pause', async (c) => {
    const outcome = await rounds.runCommand((game) => pause(game, Date.now()));
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  app.post('/api/admin/resume', async (c) => {
    const outcome = await rounds.runCommand((game) => resume(game, Date.now(), Math.random));
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  // Close Zone early and Hold Zone act on the next Zone to close; a refusal says why (e.g. its warning is already out).
  app.post('/api/admin/close-zone-early', async (c) => {
    const outcome = await rounds.runCommand(closeZoneEarly);
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  app.post('/api/admin/hold-zone', async (c) => {
    const outcome = await rounds.runCommand(holdZone);
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  // Start Final arena sets the pending trigger; its undo is refused while the living count holds the count trigger.
  app.post('/api/admin/start-final-arena', async (c) => {
    const outcome = await rounds.runCommand((game) => startFinalArena(game, Date.now()));
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  app.post('/api/admin/undo-start-final-arena', async (c) => {
    const outcome = await rounds.runCommand(undoStartFinalArena);
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  app.post('/api/admin/confirm-result', async (c) => {
    const outcome = await rounds.runCommand(confirmResult);
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  // HQ entry: pullerId is the GM's pick, or null for "no Kill". A death already recorded is refused with its record.
  app.post('/api/admin/players/:id/death', async (c) => {
    const { pullerId } = await c.req.json().catch(() => ({}));
    if (pullerId !== null && typeof pullerId !== 'string') return c.json({ error: 'Pick who pulled them.' }, 400);
    const at = Date.now();
    const outcome = await rounds.runCommand((game) => enterDeath(game, { playerId: c.req.param('id'), pullerId, at }));
    if (!('refusal' in outcome)) return c.json({ ok: true });
    const existing = (outcome as { existing?: Death }).existing;
    return c.json({ error: outcome.refusal, death: existing && deathView(cache.state().names, existing) }, 409);
  });

  // Arena death (Final arena): no puller, no Kill. A death already recorded is refused with its record.
  app.post('/api/admin/players/:id/arena-death', async (c) => {
    const outcome = await rounds.runCommand((game) => arenaDeath(game, c.req.param('id'), Date.now()));
    if (!('refusal' in outcome)) return c.json({ ok: true });
    const existing = (outcome as { existing?: Death }).existing;
    return c.json({ error: outcome.refusal, death: existing && deathView(cache.state().names, existing) }, 409);
  });

  // Change puller: moves a death's Kill to pullerId, or removes it (null). Messages both pullers; the ring is not touched.
  app.post('/api/admin/deaths/:id/puller', async (c) => {
    const { pullerId } = await c.req.json().catch(() => ({}));
    if (pullerId !== null && typeof pullerId !== 'string') return c.json({ error: 'Pick who pulled them.' }, 400);
    const outcome = await rounds.runCommand((game) => changePuller(game, { deathId: c.req.param('id'), pullerId }));
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  // Revive, Returned and Undo Returned on a player; a stale press is refused with the player's current state.
  app.post('/api/admin/players/:id/revive', async (c) => {
    const outcome = await rounds.runCommand((game) => reviveAndReopen(game, c.req.param('id'), Date.now(), Math.random));
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  app.post('/api/admin/players/:id/returned', async (c) => {
    const outcome = await rounds.runCommand((game) => markReturned(game, c.req.param('id'), Date.now()));
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  app.post('/api/admin/players/:id/undo-returned', async (c) => {
    const outcome = await rounds.runCommand((game) => undoReturned(game, c.req.param('id')));
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  // Bonus Kill: amount is added to the player's Kill count; the engine checks the range and the take-back.
  app.post('/api/admin/players/:id/bonus-kill', async (c) => {
    const { amount } = await c.req.json().catch(() => ({}));
    if (!Number.isInteger(amount)) return c.json({ error: 'Type a whole number.' }, 400);
    const outcome = await rounds.runCommand((game) => bonusKill(game, c.req.param('id'), amount));
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  // Remove: off the Roster at once, in any state, releasing the claim; an In-ring player's ring is repaired as at a death,
  // with no Kill. Ask again is the same Remove with the Ask again message.
  app.post('/api/admin/players/:id/remove', async (c) => {
    const outcome = await rounds.runCommand((game) => removePlayer(game, c.req.param('id'), Date.now()));
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  app.post('/api/admin/players/:id/ask-again', async (c) => {
    const outcome = await rounds.runCommand((game) => removePlayer(game, c.req.param('id'), Date.now(), true));
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true });
  });

  // Broadcast: the GM's text to the whole Roster, in any state; answers how many players it went to.
  app.post('/api/admin/broadcast', async (c) => {
    const { text } = await c.req.json().catch(() => ({}));
    if (typeof text !== 'string') return c.json({ error: 'Type a message first.' }, 400);
    const outcome = await rounds.runCommand((game) => broadcast(game, text));
    return 'refusal' in outcome ? c.json({ error: outcome.refusal }, 409) : c.json({ ok: true, sent: outcome.messages.length });
  });

  // The Portal, open to anyone: no answer is cached, and a body is limited before it is read.
  app.use('/api/play/*', async (c, next) => {
    await next();
    c.header('cache-control', 'no-store');
  });
  app.use('/api/play/*', bodyLimit({ maxSize: MAX_PLAY_BYTES, onError: (c) => c.json({ error: 'That is too much to read.' }, 413) }));

  // Whether key is the entry's current portalKey, once the live cache has loaded. An entry without one matches nothing.
  async function keyMatches(entryId: unknown, key: unknown): Promise<boolean> {
    await cache.ready;
    if (typeof entryId !== 'string' || typeof key !== 'string') return false;
    const portalKey = cache.state().namelist[entryId]?.portalKey;
    return !!portalKey && timingSafeEqual(sha256(key), sha256(portalKey));
  }

  const startPlayerSession = (c: Context, entryId: string, key: string) =>
    setCookie(c, 'player', `${entryId}.${key}`, {
      httpOnly: true,
      sameSite: 'Strict',
      path: '/',
      maxAge: PLAYER_SESSION_SECONDS,
      secure: c.req.header('x-forwarded-proto') === 'https',
    });

  // Opening a personal link. Claims nothing: that is /api/play/join.
  app.post('/api/play/sign-in', async (c) => {
    const { entryId, key } = (await c.req.json().catch(() => null)) ?? {};
    if (!(await keyMatches(entryId, key))) return c.json({ error: 'This link no longer works. See HQ.' }, 401);
    if (heldOnTelegram(entryId, cache.state().namelist[entryId])) {
      await players.flag(portalAccount(entryId), [entryId]);
      return c.json({ error: alreadyClaimed() }, 409);
    }
    startPlayerSession(c, entryId, key);
    return c.json({ ok: true });
  });

  // The cookie's entry ID and key.
  const playerSession = (c: Context) => (getCookie(c, 'player') ?? '').split('.');
  // Every route below needs the session: a cookie holding the entry's current key, so Ask again and Remove end it.
  // botUsername is for a scan's Open in Telegram.
  app.use('/api/play/*', async (c, next) => {
    const [entryId, key] = playerSession(c);
    if (!(await keyMatches(entryId, key))) return c.json({ error: "You're signed out. See HQ for a new link.", botUsername: botUsername() ?? null }, 401);
    await next();
  });

  // One code or scan at a time for each player: every command waits in one queue, which a burst would hold up for everyone.
  const busy = new Set<string>(); // entry IDs
  const oneAtATime = async (c: Context, next: Next) => {
    const [entryId] = playerSession(c);
    if (busy.has(entryId)) return c.json({ error: 'One at a time, 47. Try again.' }, 429);
    busy.add(entryId);
    try {
      await next();
    } finally {
      busy.delete(entryId);
    }
  };

  // "Yes, that's me". A claim that is written replaces the key, so this browser gets the new one and every other is signed out.
  // A second tap is onRoster, and an Already claimed refusal is flagged by the claim itself.
  app.post('/api/play/join', async (c) => {
    const [entryId, key] = playerSession(c);
    const newKey = newToken();
    const { result } = await players.claim(portalAccount(entryId), entryId, { key, newKey });
    if (result === 'alreadyClaimed') return c.json({ error: alreadyClaimed() }, 409);
    if (result === 'badEntry') return c.json({ error: 'This link no longer works. See HQ.' }, 401);
    if (result === 'joined') startPlayerSession(c, entryId, newKey);
    return c.json({ ok: true });
  });

  app.get('/api/play/state', (c) => {
    const [entryId] = playerSession(c);
    const state = cache.state();
    const { namelist: entries, roster } = state;
    const playerId = portalPlayerId(entryId);
    const entry = entries[entryId];
    if (heldOnTelegram(entryId, entry)) return c.json({ error: alreadyClaimed() }, 409);
    if (roster.some((p) => p.id === playerId)) return c.json({ joined: true, ...playerView(state, playerId, Date.now()) });
    return c.json({ joined: false, entryId, name: entry.name, photoAt: entry.photoAt ?? null });
  });

  // Show my code. An empty refusal is a player not on the Roster. The code is only in this answer: it is not stored as a message.
  app.post('/api/play/code', oneAtATime, async (c) => {
    const [entryId] = playerSession(c);
    const outcome = await rounds.runCommand((game) => showMyCode(game, portalPlayerId(entryId), newToken(), Date.now(), botUsername(), publicBaseUrl));
    if ('refusal' in outcome) return c.json({ refusal: outcome.refusal });
    const [{ text, qr }] = outcome.messages;
    return c.json({ caption: text, qr: `data:image/png;base64,${qrPng(qr!).toString('base64')}`, expiresAt: outcome.code!.mintedAt + CODE_LIFETIME_MS });
  });

  // A scan opened on the Portal. The answer has the scanner's own lines only, for a Kill and a refusal alike.
  // Not a new Target's: the answer stays on the page, and would still name it after the next Rotation.
  app.post('/api/play/scan', oneAtATime, async (c) => {
    const { token } = (await c.req.json().catch(() => null)) ?? {};
    if (typeof token !== 'string') return c.json({ error: 'No code in that scan.' }, 400);
    const playerId = portalPlayerId(playerSession(c)[0]);
    const now = Date.now();
    const outcome = await rounds.runCommand((game) => scan(game, { scannerId: playerId, scannerChatId: null, tapAt: now, now }), token);
    return c.json({ messages: (outcome.messages ?? []).filter((m) => m.playerId === playerId && m.targetRotation === undefined).map((m) => m.text) });
  });

  // The player's own photo, or their Target's at this moment, by the rule the screen follows: no Target shown, no photo.
  app.get('/api/play/photo/:entryId', async (c) => {
    const [entryId] = playerSession(c);
    const asked = c.req.param('entryId');
    const state = cache.state();
    const allowed = asked === entryId || asked === playerView(state, portalPlayerId(entryId), Date.now()).target?.entryId;
    const photo = allowed && !heldOnTelegram(entryId, state.namelist[entryId]) ? await photos.get(asked) : undefined;
    if (!photo) return c.json({ error: 'No photo.' }, 404);
    return c.body(new Uint8Array(photo.jpeg), 200, { 'content-type': 'image/jpeg' });
  });

  // The TV board, open to anyone (no passcode), from the listener cache.
  app.get('/api/board', (c) => c.json(boardView(cache.state(), Date.now())));

  app.get('/health', async (c) => {
    await readConfigCurrent(db);
    return c.json({ ok: true });
  });

  app.get('/admin', serveStatic({ path: 'dist/web/admin.html' }));
  app.get('/board', serveStatic({ path: 'dist/web/board.html' }));
  app.get('/play', serveStatic({ path: 'dist/web/play.html' }));
  app.use('/assets/*', serveStatic({ root: 'dist/web' }));

  return app;
}
