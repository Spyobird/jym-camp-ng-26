# Show my code on the Portal, and the link by Hitman

Type: task
Status: resolved
Blocked by: 03

## Goal

A Portal player taps **Show my code** and the page fills with a QR code for 2 minutes. Every code, whoever owns it, carries the link that suits its mint-time Hitman: a Telegram link for a Hitman on Telegram, a Portal link for a Portal player.

## Scope

Rules are in [spec.md](../spec.md), Show my code; vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). A **Portal player** is a player whose `chatId` is `null`.

**Environment limits**: never call the real Telegram API (test with a stubbed one), never touch the deployed database, never deploy. Emulator tests skip without `FIRESTORE_EMULATOR_HOST`.

**Engine** (`src/engine/code.ts`): `showMyCode` gets an optional sixth parameter, and the fifth may be undefined: `(game, playerId, token, now, botUsername: string | undefined, publicBaseUrl?: string)`. The existing calls in the tests then stay as they are.

- The link follows the mint-time Hitman, which is already computed with `hitmanOf(loopOf(round, playerId), playerId)`. Look that player up in `game.roster`:

| Mint-time Hitman | `qr` |
| --- | --- |
| `chatId` is `null` | `<publicBaseUrl>/play#scan=<token>` |
| Anyone else, or no Hitman (alone in a loop, `hitman: ''`) | `https://t.me/<botUsername>?start=<token>`, as today |

- Test for `chatId === null`, not for a falsy `chatId`: with no Hitman, or a Hitman missing from `game.roster` (as in `src/bot/bot.test.ts`, where the ring holds `'1'` but the Roster does not), the link is the Telegram one.
- The owner's own kind never matters to the link. A Telegram owner hunted by a Portal player gets a Portal link.
- If the part the link needs is missing (`botUsername` for a Telegram link, `publicBaseUrl` for a Portal link), return a refusal and no `code`, so nothing is minted and the owner's earlier code is not cancelled. This check comes after all the existing refusals. A Portal link does not need the bot's username.
- The refusal's text is a new line in `src/bot/messages.ts`, marked as a default for the user to review, like `codeRefusedWaiting`: `🕶 I can't make your code just yet. Try again in a minute, or go to HQ.`
- `PUBLIC_BASE_URL` has no trailing slash (`.env.example`).

**Bot** (`src/bot/bot.ts`, `src/main.ts`): `createBot` gets a last parameter `publicBaseUrl?: string`, passed on by `code(ctx)`; `main.ts` gives it `process.env.PUBLIC_BASE_URL`. The code photo still goes out through the send queue, which makes the PNG from `qr`, unchanged.

**Route** (`src/web/app.ts`): `POST /api/play/code`, no body, behind the `player` cookie check that ticket 02 put on `/api/play/*` (401 when it does not match, `Cache-Control: no-store`).

- Runs `rounds.runCommand` with `showMyCode` for the session's player `web-<entryId>`, `newToken()` (`src/bot/bot.ts`), `Date.now()`, `botUsername()` and the public base URL that ticket 02 gave `createApp`.
- Answers 200 with `{ refusal }`, or with `{ caption, qr, expiresAt }`: `caption` is the message's text, `qr` is `data:image/png;base64,...` from `qrPng` (`src/bot/qr.ts`), `expiresAt` is the code's `mintedAt` plus 2 minutes. Export `CODE_LIFETIME_MS` from `src/engine/scan.ts` instead of writing the 2 minutes again.
- The refusal is `''` for a session whose player is not on the Roster (signed in, not joined). The page has no Show my code button then.

**Not stored**: the caption message has a `qr`, so ticket 01's store already skips it and it never appears in the Messages list. Nothing to build here.

**Page** (`web/play.tsx`, from tickets 02 and 03):

- **Show my code**, large, in the place the spec gives it (between Kills and Messages), always reachable without scrolling. It is shown on the whole game screen, in every phase: the refusal text says why there is no code, as on Telegram. Disabled while its POST runs, since a second tap would cancel the first code.
- The code fills the screen on a white background: the QR code as wide as the phone allows, the caption, and a countdown to `expiresAt`. Use `timeLeft` and `mmss` from `web/countdown.ts` with the server-time offset the page already keeps, so a phone with a wrong clock shows the right time.
- It closes on a tap, when the countdown reaches zero, and when a poll shows the player dead.
- Polling goes on while it is open. Messages with a time at or after the code's mint (`expiresAt` minus 2 minutes) show under the code, so a refused scan is seen.
- A refusal is shown on the game screen. A failed POST shows "No connection. Try again." A 401 does what ticket 03 does for a 401.

## Not in scope

- What a `#scan=` link does when opened, and `POST /api/play/scan`: [Scanning on the Portal](05-scanning-on-the-portal.md). Until then a Portal link opens the page and nothing more.
- Code lifetime, who may show a code, the wording of the existing refusals and the caption.
- The bot's rule for old `/code` requests.
- Raising the phone's brightness (a web page cannot).

## Spec sections

In [spec.md](../spec.md):
- Show my code
- Game screen (item 6)
- Personal link (`PUBLIC_BASE_URL`), Session

## Acceptance

- [x] Engine test (`src/engine/code.test.ts`), all four pairings, checking the exact `qr`: Telegram owner and Telegram Hitman → `https://t.me/...`; Telegram owner and Portal Hitman → `<base>/play#scan=<token>`; Portal owner and Telegram Hitman → `https://t.me/...`; Portal owner and Portal Hitman → `<base>/play#scan=<token>`.
- [x] Engine test: a Portal player alone in the ring gets a Telegram link and `hitman: ''`.
- [x] Engine test: with the Top ring split, the link follows the Hitman in the owner's own loop (`loopOf`), not the previous player in `round.ring`.
- [x] Engine test: Telegram link needed and no bot username → the new refusal, with no `code` in the outcome; Portal link needed and no bot username → a code; Portal link needed and no base URL → the new refusal. A dead player with no bot username still gets the "already down" refusal.
- [x] Bot test (`src/bot/bot.test.ts`, `memoryRounds`): `/code` from a Telegram owner whose Hitman is on the Roster with `chatId: null` gives a `qr` with the Portal link; the existing tests with a Telegram link pass unchanged.
- [x] Route test (`src/web/app.test.ts`): in play, `POST /api/play/code` answers the caption, `expiresAt` two minutes after the mint, and a `qr` whose bytes equal `qrPng` of the `qr` in the outcome's message (`outbound` in the test holds it). No Round → 200 `{ refusal }` with the catalogue's text. Bot username unknown and a Telegram Hitman → the new refusal. No cookie, or a cleared key → 401 and no command run.
- [x] Manual, Chrome device mode with in-memory stand-ins: the code opens full screen on white, counts down, and closes on a tap, at zero and on death; a message that arrives while it is open shows under it; the button is reachable without scrolling on a small phone (375 x 667).
- [x] CHANGELOG line under Unreleased, Added.
- [x] Existing tests still pass (`npm run build` and `npm test`).

Reading the QR code with real phones, in the dark, is in [Two-phone check](08-two-phone-check.md).

## Open questions

- **The new refusal's wording** is a draft for the user to review in ticket 08. Does not block.

## Comments

- 2026-12-29, built:
  - `src/engine/code.ts`: the link by mint-time Hitman, and the new refusal `codeRefusedNoLink` (`src/bot/messages.ts`). `createBot` and `main.ts` pass on `PUBLIC_BASE_URL`.
  - `src/web/app.ts`: `POST /api/play/code`. `CODE_LIFETIME_MS` is exported from `src/engine/scan.ts`.
  - `web/play.tsx`, `web/style.css`: the button is last on the page and stuck to the bottom of the screen, so at 360 x 560 it is in reach and the last message still scrolls clear of it. A refusal shows just above it, and goes at the next tap or when the player's status changes. In the open code, messages come between the countdown and the caption, so a refused scan is seen without scrolling at 360 x 560. A **Close** button is there too, though a tap anywhere closes it.
  - Browser checks: headless Chrome at 360 x 560 and 375 x 667, driven by a script, against `createApp` with an in-memory game, the browser's clock an hour slow. The codes on the screenshots, one for each kind of Hitman, decoded to the minted links. Not checked on a real phone (ticket 08).
  - Drafts for the user to review: the new refusal, "No connection. Try again." and "Close".
