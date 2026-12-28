# Scanning on the Portal

Type: task
Status: resolved
Blocked by: 04

## Goal

A Portal Hitman points the phone's camera app at their Target's code. The page opens and the Kill is recorded at once, with no tap. If the scan fails, or the browser is not signed in, the page says what to do.

## Scope

Rules are in [spec.md](../spec.md), Scanning; vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). A Portal player's ID is `web-<entryId>` and their `chatId` is `null`. Ticket 04 made codes for a Portal Hitman carry `<PUBLIC_BASE_URL>/play#scan=<token>`.

**Environment limits**: never call the real Telegram API, never touch the deployed database, never deploy.

**Engine** (`src/engine/scan.ts`): nothing to build. Since night-game ticket 54, `scan` itself answers a used code scanned again by its own Hitman, on Telegram or the Portal, with `✅ That one is already on the record, 47.` (refusal `Already on the record`). It writes nothing, messages nobody else, and comes before every other check, so it also answers when the Round has since been Paused or the scanner has died, and still does after a Revive has struck that Kill (accepted). Do not write another check or another line for it.

**Route** (`src/web/app.ts`): `POST /api/play/scan` with `{ token }`, behind the `player` cookie check that ticket 02 put on `/api/play/*`.

- Runs `rounds.runCommand((game) => scan(game, { scannerId: playerId, scannerChatId: null, tapAt: now, now }), token)`. `tapAt` equals `now`, so "Scan arrived late" cannot happen. The second argument makes the transaction read the code; `src/store/rounds.ts` already ignores a token that is not well formed, which then gets the "That code is dead" answer. A `token` that is not a string is a 400.
- Answers 200 with `{ messages: string[] }`, for a Kill and for a refusal alike: the texts of the outcome's messages whose `playerId` is this player, in order, without any that carry a Target (`targetRotation`). A Kill gives the Kill line; the inherited Target, if there is one, shows under Target and Messages. A player who scans their own code gets both lines.
- A repeat of a scan that did record needs no case of its own: `scan`'s one line comes back like any other refusal's.
- The other phone hears through its own channel: `runCommand` sends the outcome's messages after the commit, as for a Telegram scan. The route sends nothing itself.
- **401**: the page needs the bot's username to offer Open in Telegram. The cookie check's 401 body gets `botUsername` (from `botUsername()`, `null` when not known yet). It is public: every join link carries it. Nothing is recorded and no command runs.

**Page** (`web/play.tsx`):

- On load, and on `hashchange` (the page may already be open, and then only the fragment changes), read `#scan=<token>`. Use the same place that reads ticket 02's `#join=`.
- Post the token at once, without waiting for the first state poll. Take it out of the address bar with `history.replaceState` only once the server has answered (200 or 401); keep it in memory for Try again and Open in Telegram. After an answer, reloading or going back to the page must not scan again. With no answer, a timeout or a 5xx it stays, so a reload posts it again: the code's 2-minute life limits that.
- Time the post out after 10 seconds (`AbortSignal.timeout(10_000)`).
- A new `#scan=` replaces whatever the last scan left on the screen, and a late answer to an older scan does not overwrite it.
- If Show my code is open, close it, so the result is seen.

| Answer | What the page shows |
| --- | --- |
| 200 | The texts, at the top of the page (over "Is this you?" too, for a player who has not joined), until the player dismisses them or scans again. Poll the state at once, so the new Target follows |
| No answer, a timeout, or any other error status | "That scan didn't get through", with **Try again** and "or take them to HQ". Try again posts the same token. The page never retries by itself |
| 401 | "This browser isn't signed in. If they're your Target, take them to HQ.", with **Open in Telegram**, a link to `https://t.me/<botUsername>?start=<token>`. Without a `botUsername`, the text alone |

- The 401 screen wins over ticket 03's "You're signed out" screen, whichever answer comes first: the state poll gets its own 401 on the same page load. The rest of what ticket 03 does on a 401 (drop everything) stays.
- Put the token in the Telegram link with `encodeURIComponent`: it comes from the address bar.
- Try again is disabled while its post runs.
- The page's own lines above are the spec's wording, drafts for the user to review in ticket 08.

## Not in scope

- A QR scanner inside the page, a confirm step, and automatic retries.
- Any change to the order of checks, the refusals, the 30-second rule or code lifetime for Telegram scans.
- What the bot does with a scan from someone who is not the Hitman (unchanged).
- Keeping a token to scan again after signing in.

## Spec sections

In [spec.md](../spec.md):
- Scanning
- Session (the cookie and 401)
- Messages
- Decisions 9 and 10

## Acceptance

**Test stand-in first** (`src/web/app.test.ts`): the in-memory `rounds.runCommand` ignores the code token, does not keep codes, and drops a refusal's messages. The real store does all three (`src/store/rounds.ts`). Bring it in line: keep each outcome's `code` by token, put the token's code in `game.code`, and push a refusal's messages to `outbound`. Without this the tests below pass whatever the route does.

- [x] Engine test (`src/engine/scan.test.ts`): a Portal Hitman's scan records the Kill, uses the code and gives the scanner's messages `chatId: null`.
- [x] Route test: a Portal Hitman scans a live code → 200 with the Kill line only; the inherited Target's line and the owner's death message are in `outbound`; the Kill count is 1.
- [x] Route test: the same post again → 200 with only the "already on the record" line, nothing new in `outbound`, and the Kill count still 1.
- [x] Route test: a bystander gets only their own line, never the owner's; an unknown and a malformed token get "That code is dead"; `{}` and `{ token: 42 }` are a 400.
- [x] Route test: no cookie, and a cookie whose key was cleared → 401 with `botUsername`, the code still live, nothing in `outbound`; `botUsername` is `null` when the bot's is not known.
- [x] Manual, Chrome device mode with in-memory stand-ins:
  - opening `/play#scan=<token>` signed in records the Kill with no tap, and the token leaves the address bar once the answer comes; a reload does not scan again;
  - with `/play` already open, changing only the fragment to `#scan=<token>` scans too;
  - with the network off, "That scan didn't get through", the token still in the address bar, and no retry by itself; with it back on, Try again records it;
  - with the answer held back past 10 seconds after the Kill was recorded, Try again shows "already on the record" and the count goes up once;
  - in a private window, the not-signed-in screen with Open in Telegram linking to the same token, and it does not turn into "You're signed out".
- [x] CHANGELOG line under Unreleased, Added.
- [x] Existing tests still pass (`npm run build` and `npm test`).

Whether a real phone's camera app opens the signed-in browser is in [Two-phone check](08-two-phone-check.md).

## Comments

- 2026-12-29, built:
  - `src/web/app.ts`: `POST /api/play/scan`, and `botUsername` in the session check's 401.
  - `web/play.tsx`, `web/style.css`: the scan is posted on load and on `hashchange`; its result is at the top of the page, which scrolls up to it. A sign-in that is answered late no longer clears a scan opened since from the address bar, nor the other way round.
  - `src/web/app.test.ts`: the stand-in keeps codes and sends a refusal's messages. The engine test asked for was already there, from ticket 01 (`src/engine/scan.test.ts`, "a Portal scanner and a Portal owner").
  - Leftovers from the review of ticket 04: a route test for a code whose Hitman is on the Portal, which fails without `publicBaseUrl` in `src/web/app.ts`; the open code is a native `<dialog>` (focus stays inside, Escape closes it), ignores taps in its first 500 ms, and shows "Connection lost" under the code while polls fail.
  - Browser checks: headless Chrome at 360 x 560, driven by a script, against `createApp` with an in-memory game. The private window was a separate browser context. Not checked on a real phone (ticket 08).
  - After a review: while a first scan is being posted, the page shows only "Reporting your scan, 47. Hold on.", so "You're signed out" does not show first and no code opens over the result. A scan that is answered 200 drops a personal link that never got through, since the browser is signed in, and polling starts. Before iOS 16 there is no `AbortSignal.timeout`: the page works, but a request there ends at the browser's own limit, not after 10 seconds.
  - Drafts for the user to review: the page's lines in the table above, "Reporting your scan, 47. Hold on.", "Close" on a scan's result, and "Connection lost" under the code.
- 2026-12-29, after the final review: a scan's result no longer carries the inherited Target's line. It stayed in the box until Close, so after a Rotation or in a Pause it named an old Target above the real one. The new Target shows under Target and Messages; the page already polled at once after a scan is answered. Checked in headless Chrome: a Kill, then a Rotation, then a Pause.
