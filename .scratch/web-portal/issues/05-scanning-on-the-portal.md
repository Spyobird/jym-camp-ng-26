# Scanning on the Portal

Type: task
Status: open
Blocked by: 04

## Goal

A Portal Hitman points the phone's camera app at their Target's code. The page opens and the Kill is recorded at once, with no tap. If the scan fails, or the browser is not signed in, the page says what to do.

## Scope

Rules are in [spec.md](../spec.md), Scanning; vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). A Portal player's ID is `web-<entryId>` and their `chatId` is `null`. Ticket 04 made codes for a Portal Hitman carry `<PUBLIC_BASE_URL>/play#scan=<token>`.

**Environment limits**: never call the real Telegram API, never touch the deployed database, never deploy.

**Engine** (`src/engine/scan.ts`): `scan` itself does not change; the bot's calls behave as today, and a replayed Telegram scan still gets "That code is dead". Add a small command beside it for the Portal, `portalScan(game: Game, playerId: string, now: number): Outcome`:

1. If `game.code` is `used` and its `hitman` is this player, this is a repeat of a scan that did record: return `{ refusal: 'Already recorded', messages: [] }`. It writes nothing and messages nobody. This comes before every other check, so it also answers when the Round has since been Paused or the scanner has died, and still does after a Revive has struck that Kill (accepted).
2. Otherwise return `scan(game, { scannerId: playerId, scannerChatId: null, tapAt: now, now })`. `tapAt` equals `now`, so "Scan arrived late" cannot happen.

**Route** (`src/web/app.ts`): `POST /api/play/scan` with `{ token }`, behind the `player` cookie check that ticket 02 put on `/api/play/*`.

- Runs `rounds.runCommand((game) => portalScan(...), token)`. The second argument makes the transaction read the code; `src/store/rounds.ts` already ignores a token that is not well formed, which then gets the "That code is dead" answer. A `token` that is not a string is a 400.
- Answers 200 with `{ messages: string[] }`, for a Kill and for a refusal alike: the texts of the outcome's messages whose `playerId` is this player, in order. A Kill gives the Kill line, then the inherited Target if there is one. A player who scans their own code gets both lines.
- For `Already recorded` it answers one line, new in `src/bot/messages.ts` and marked as a default for the user to review: `✅ That one is already on the record, 47.` It gives no Kill count, since the count may have moved on.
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

- [ ] Engine test (`src/engine/scan.test.ts`): a Portal Hitman's scan records the Kill, uses the code and gives the scanner's messages `chatId: null`.
- [ ] Engine test: the same player scanning the used code again → `Already recorded`, no messages, no writes, also with the Round Paused; another player scanning that used code → the "Code expired or used" refusal to both phones, as today. The existing test "a replay after a Kill gets 'Code expired or used'" passes unchanged.
- [ ] Route test: a Portal Hitman scans a live code → 200 with the Kill line and the inherited Target's line; the owner's death message is in `outbound`; the Kill count is 1.
- [ ] Route test: the same post again → 200 with only the "already on the record" line, nothing new in `outbound`, and the Kill count still 1.
- [ ] Route test: a bystander gets only their own line, never the owner's; an unknown and a malformed token get "That code is dead"; `{}` and `{ token: 42 }` are a 400.
- [ ] Route test: no cookie, and a cookie whose key was cleared → 401 with `botUsername`, the code still live, nothing in `outbound`; `botUsername` is `null` when the bot's is not known.
- [ ] Manual, Chrome device mode with in-memory stand-ins:
  - opening `/play#scan=<token>` signed in records the Kill with no tap, and the token leaves the address bar once the answer comes; a reload does not scan again;
  - with `/play` already open, changing only the fragment to `#scan=<token>` scans too;
  - with the network off, "That scan didn't get through", the token still in the address bar, and no retry by itself; with it back on, Try again records it;
  - with the answer held back past 10 seconds after the Kill was recorded, Try again shows "already on the record" and the count goes up once;
  - in a private window, the not-signed-in screen with Open in Telegram linking to the same token, and it does not turn into "You're signed out".
- [ ] CHANGELOG line under Unreleased, Added.
- [ ] Existing tests still pass (`npm run build` and `npm test`).

Whether a real phone's camera app opens the signed-in browser is in [Two-phone check](08-two-phone-check.md).

