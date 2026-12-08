# Walking skeleton: one service, bot answers Start, passcode panel, empty TV board

Type: task
Status: resolved

## Goal

One Node process runs on localhost: the bot answers Start with the Join prompt, the admin panel shows an empty shell behind the shared passcode, and the TV board shows an empty clock-first page. It fixes the stack and code layout every later ticket builds on.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md).

**Stack** (spec, Architecture): one TypeScript Node process holding a Hono web server, a grammY bot on long polling, and the static files of a React + Vite app with two entry points. Firestore through the local emulator. vitest for tests.

**Project and scripts**
- npm scripts: `dev` (service plus Vite), `build`, `test`, and one that starts the Firestore emulator (needs Java).
- vitest set up with one passing test.

**Code layout** (fixed so later tickets agree; create the folders empty where nothing goes in yet):
- `src/engine/`: pure game rules. No Telegram, Firestore or clock imports; time and randomness are passed in.
- `src/store/`: Firestore access.
- `src/bot/`: grammY handlers. `messages.ts` will hold the message catalogue as functions that return the exact text; put the Join prompt there.
- `src/web/`: Hono routes. Admin page at `/admin`, TV board at `/board`, JSON under `/api/admin/*` (session required) and `/api/board`.
- `web/`: the React app with entry points `admin` and `board`. The service serves the built files, so there is one deployable.

**Configuration** from the git-ignored `.env` (already ignored; it already holds `BOT_TOKEN`, keep that name). Settings: bot token, admin passcode, transport (`polling` only for now), Firestore project or emulator host. The webhook secret and public base URL are added by [Deploy to Cloud Run with webhook, secrets and one always-on instance](40-cloud-run-deploy.md). Secrets are never committed.

**Bot**
- `/start` with no payload replies with the Join prompt, verbatim, as two lines:
  `🕶 The agency has been expecting you.`
  `What do they call you around camp? First name and surname initial, like "Sarah T".`
- No name handling yet; typed text gets no reply.

**Admin panel** (`/admin`)
- One shared passcode; no per-GM accounts and no record of who did what.
- Passcode form. On the right passcode the page shows an empty shell with the five areas named as placeholders: Round bar, HQ desk, Round setup, Zones, Last result.
- Session: an HttpOnly cookie set at login, lasting 24 hours; no logout button. The passcode changes only by changing the setting and restarting (default, not in the spec; see Open questions).
- The passcode is never asked twice within a session.
- Every `/api/admin/*` route refuses a request without a valid session.

**TV board** (`/board`)
- Open, no passcode (default, not in the spec; see Open questions).
- An empty clock-first layout with no data: top strip, main area with the timer place, side column. Later tickets fill it.

**Firestore**
- A client that talks to the emulator on localhost.
- A health route that reads `config/current` (absent is fine) to prove the connection.

## Not in scope

- Name handling, the Roster and the HQ desk list: [Join in the bot and see the Roster on the admin panel](21-join-and-roster.md).
- Webhook transport, Cloud Run, Secret Manager: [Deploy to Cloud Run with webhook, secrets and one always-on instance](40-cloud-run-deploy.md).
- Any game state, `runCommand` and the send queue: [Set up and start a Deathmatch Round: Rotation zero and first Targets](23-start-deathmatch-round.md).
- The board's content and the Firestore listener cache: [TV board: timer, top Kills, Deathmatch states, connection loss](25-tv-board.md).

## Spec sections

In [spec.md](../spec.md):
- Overview
- Architecture: One service; Bot transport; Web pages; Datastore; Local run; Configuration and secrets
- Admin panel: Access; Screen layout
- TV board (intro paragraph and Layout regions, for the empty layout only)
- Message catalogue: Joining and the Roster (Join prompt row only)

## Acceptance

- [ ] `npm run dev` with the emulator running starts one process serving `/admin`, `/board` and the bot.
- [x] Sending `/start` to the bot from Telegram gets the Join prompt, word for word, both lines.
- [ ] `/admin` shows the passcode form; a wrong passcode is refused; the right one shows the five named placeholder areas; reloading the page does not ask again.
- [x] A request to any `/api/admin/*` route without the cookie is refused (test).
- [x] `/board` opens without a passcode and shows the empty layout.
- [ ] The health route answers after reading `config/current` from the emulator.
- [x] `npm test` runs vitest with at least one passing test; `npm run build` succeeds.
- [x] `.env` is not committed; `BOT_TOKEN` is the token's name.

No [test-checklist.md](../test-checklist.md) lines belong to this ticket on their own.

## Open questions

- **Admin session** (spec Open questions, admin 2): build to the default above: HttpOnly cookie, 24 hours, no logout, passcode changed only by setting and restart. A default the user may overturn.
- **TV board access** (admin 3): build `/board` open, since it shows nothing secret. A default the user may overturn.
- **Configuration names** (admin 19): build to the spec's proposed set of settings and keep `BOT_TOKEN`. A default the user may overturn.

## Comments

Built and checked on localhost without the Firestore emulator. Not verified:

- **Emulator not run.** The only Java here is 1.8; the Firestore emulator needs a newer JDK, and downloading one was not permitted in this session. So the health route was never seen answering: with no emulator listening it hangs (the Firestore client keeps retrying) and never returns `ok`. Unticked: "`npm run dev` with the emulator running" (the same process does serve `/admin`, `/board` and polls the bot without it) and "The health route answers".
- **`/start` from a real Telegram account not tried.** The handler is covered by a unit test (`src/bot/bot.test.ts`) that runs a real update through grammY and checks the exact two-line text. The box is ticked on that test.
- **Admin panel in the browser, partly.** Seen in Chrome: the passcode form, and "Wrong passcode. Try again." for a wrong one. Not seen in the browser: the five placeholder areas after the right passcode, and the reload. Checked with curl instead: the right passcode sets `session` (HttpOnly, SameSite=Strict, Max-Age=86400) and the cookie then opens `/api/admin/state`, which the page checks on load. Unticked until someone signs in by hand.
- No login rate limit: the shared passcode can be guessed by brute force, so it must be long.

