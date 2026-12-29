# Portal spec: playing without Telegram

Status: agreed with the user in a grilling session, 2026-12-29. Tickets 01 to 07 are built; 08 and 09 are a person's.

This spec adds to the [Night Game system spec](../night-game/spec.md); whatever it does not mention stays as that spec says. Vocabulary is in [GLOSSARY.md](../../GLOSSARY.md). The main decision is recorded in [ADR 0007](../../docs/adr/0007-portal-players-share-the-ring.md).

## Overview

Some campers have a phone with a browser but no Telegram. The **Portal** is a web page, served by the existing service, on which they play the same game. A **Portal player** is in the same Rounds, the same ring and under the same rules as everyone else. A Portal player can hunt a Telegram player and be hunted by one.

- Expect up to about 20 Portal players on a Roster of 30 to 50.
- Telegram stays the default, because its notifications reach a locked phone. The Portal is the fallback, but nobody is checked or refused: any player may use it.
- The game is not live yet: the version with the Portal simply replaces the deployed one. The deployed service may still hold real names, photos and joined players, and the Portal shares its database. See Release.

## Decisions

From the user, 2026-12-29:

1. The Portal is a fallback in the same Rounds and ring, open to anyone.
2. A code's link matches the mint-time Hitman: a Telegram link for a Telegram Hitman, a Portal link for a Portal Hitman. Kills between two Telegram players do not change.
3. No push notifications. A Portal player opens the page to see what is new.
4. Joining is only by a private link shown by a GM. There is no name search on the web.
5. A GM's link signs the player back in, as the same player with the same Kills. (Changed after a security review: joining replaces the link, so it is the desk's Show sign-in link, not the one they joined with.)
6. A game screen, with the bot's messages listed under it in the same wording.
7. GMs give a physical signal (a whistle) for a Pause, a Zone closing, the Safe period and the end of play.
8. The game screen shows the Rotation countdown.
9. A Portal Hitman's scan records the Kill as soon as the page opens, with no confirm tap.
10. A scan opened in a browser that is not signed in records nothing and says what to do.
11. A web page cannot block saving or screenshots of a Target's photo. Accepted, with the limits under Photos.
12. Changing between Telegram and the Portal is done between Rounds, with Ask again.
13. Test locally with a throwaway bot and the emulator. Deploy only with no Round running.

## Out of scope

- Push notifications, a service worker, adding the page to the Home Screen.
- Name search or any other public way to join.
- A QR scanner inside the page. The phone's own camera scans, as on Telegram.
- Passwords or accounts.
- Moving Kills when a player changes between Telegram and the Portal.
- Players' replies.
- Any change to game rules, code lifetime, HQ entry or the TV board.

## Identity and data

A Portal player is an ordinary player to the engine.

| Where | Change |
| --- | --- |
| `players/{id}` | A Portal player's ID is `web-<entryId>`. `chatId` is `null`, which is what marks a Portal player everywhere. `telegramName` is `Portal`, `username` is `null` |
| `namelist/{entryId}` | New optional field `portalKey`: the secret in the entry's personal link, or null. A missing field means null, so existing entries need no migration |
| `portalMessages/{playerId}` | New collection: `{ messages: { at, text }[] }`, the player's last 20 messages |

- The types `Player.chatId`, `Account.chatId`, `Outbound.chatId`, `Game.roster[].chatId` and `scan`'s `scannerChatId` become `number | null`.
- `portalMessages` is its own collection because every command's transaction reads all of `players` (the reasoning of ADR 0004). No command reads `portalMessages`.
- The ID belongs to the entry, not to a person. If a wrong person joined and a GM corrects it mid-Round, the Kills stay with the entry's Portal player. Accepted.

## Personal link

- Format: `<PUBLIC_BASE_URL>/play#join=<entryId>.<portalKey>`. `portalKey` is `newToken()` (16 random bytes, base64url).
- It is a credential: whoever holds it plays as that person. The secret is in the URL fragment, so it never reaches a request log. The page removes it from the address bar once the server has answered, so a sign-in that never got through can be tried again.
- The key leaves the service only in the QR code and the player's own cookie. It is never logged and is in no answer's body.
- **Joining replaces it.** The claim that puts the player on the Roster writes a new `portalKey`, which only the browser that joined gets. So the QR code they joined with stops working, and anyone else who opened it, by mistake or not, is signed out. **Show sign-in link** on the desk shows the new one.
- Otherwise it never expires. **Ask again** and **Remove** clear `portalKey`, which kills the link and every browser signed in with it. The next time a GM shows the link, a new key is made.
- It needs `PUBLIC_BASE_URL`. Without it the route that shows the link answers 503 with a reason, so nobody can become a Portal player on a service that cannot make Portal links. On localhost, set it to the computer's LAN address so phones can open it; polling ignores it otherwise.

### Session

- Opening the link posts `{ entryId, key }` to `POST /api/play/sign-in`. If the key matches the entry's `portalKey` (in the live cache, compared in constant time) the response sets the cookie `player` to `<entryId>.<key>`: `HttpOnly`, `SameSite=Strict`, `Path=/`, 30 days, `Secure` when `x-forwarded-proto` is `https` (as the admin cookie does).
- Every other `/api/play/*` route checks the cookie against the entry's current `portalKey` in the live cache, and answers 401 if it does not match. There is no signing key and no session store: clearing or replacing `portalKey` ends every session that holds the old one.
- A join that claims the entry sets the cookie again, with the new key and the same attributes.
- One `/api/play/code` or `/api/play/scan` request at a time for each player: while one is running, another is answered 429, which the page shows as a failed request. All commands share one queue, so a burst from one player would hold up Pause and the Rotations for everyone.
- Both checks wait until the live cache has loaded (`cache.ready`), so a restart signs nobody out. A missing or empty `portalKey` never matches anything, an empty key included.
- All `/api/play/*` responses are `Cache-Control: no-store`.
- One browser is one player. Opening another entry's link replaces the session.

## Joining

1. At the desk, the page shows the Telegram join link as today, with a **No Telegram?** button that shows the personal link as a QR code instead, and a button back.
2. The player scans it **with the phone's camera app**, so the sign-in lands in the browser that later scans will open.
3. The page signs in, then shows "Is this you?" with the entry's name and registration photo, and **Yes, that's me**. Opening a link never claims by itself.
4. Yes calls the existing `players.claim` with `{ userId: 'web-<entryId>', chatId: null, telegramName: 'Portal', username: null }`. The same rules decide: joined, late joiner, or closed for this Round. A claim that is written also replaces the player's stored messages with just the reply, in the same transaction, so a new holder of the entry never sees the previous one's. It also replaces the entry's key, and the answer sets the cookie to the new one. The key the browser holds is checked in that transaction, so of two browsers on one link only one can join.
   - The live cache may be a moment behind the new key, so for 10 seconds after its own join the page takes a 401 as "not yet" and polls on.
   - If the join's answer is lost, the player has joined but is signed out. The page says they may be in and to ask the GM for the sign-in link.
5. The desk page shows "Joined on the Portal" through its polling.

Other cases:

| Case | Result |
| --- | --- |
| The entry is already claimed by this Portal player, and the link is the desk's sign-in link | Signed in, straight to the game screen, nothing written, the messages kept. This is how a player gets back in on a new browser or phone |
| The entry is claimed by a Telegram account | Refused with the existing `alreadyClaimed` text and a flag on the entry. No name or photo is shown |
| "This isn't me" | A line telling them to show the GM. Nothing is written |
| The key is wrong, cleared or replaced by a join | "This link no longer works. See HQ." |

`GET /api/admin/namelist/:id/portal-qr` (passcode) returns the PNG: it makes the key in a transaction if there is none. 404 unknown entry, 409 when a Telegram account holds the entry, 503 without `PUBLIC_BASE_URL`. It is `no-store`, and the page asks with a changing query value, so a QR from before an Ask again is never shown. For an entry held by its Portal player, the desk offers **Show sign-in link**, a QR of the key made when they joined.

## Messages

- One function, `splitSend` in `src/store/portalMessages.ts`, called once, from `src/main.ts`, as `roundStore`'s `send` callback, splits an outcome's messages: those with a `chatId` go to the Telegram send queue, unchanged; those with `chatId: null` go to the Portal message store. Portal messages never enter the Telegram queue, so neither can delay the other.
- The Portal store (`src/store/portalMessages.ts`) writes all players in parallel, one transaction per player, adding their messages in order, sorted by the time `send` was called, and keeping the last 20.
- A message with a `qr` is not stored: the Show my code response carries it.
- A failed write is logged and not retried beyond what the Firestore client does. The game screen comes from the live state, so a lost message never leaves a wrong Target.
- `resendTargets` skips players whose `chatId` is null, so they are never owed a Target. No delivery is recorded in their `targetSentRotation`.
- `removePlayer` sends no message to a Portal player: their session has ended and the page says so.
- The live cache listens on `portalMessages`, so a poll reads nothing from Firestore.
- All texts are the existing catalogue's.

## Game screen

One page, `web/play.html` and `web/play.tsx`, served at `/play`. It is made for a phone held in the dark.

It polls `GET /api/play/state` every 3 seconds while it is visible, and at once when it becomes visible. A hidden page does not poll, so an idle one does not keep the service awake. The answer is built by a pure function, `playerView(state, playerId, now)` in `src/engine/playerView.ts`, from the live cache. It reuses `boardView` for the clock, caption and announcement.

From top to bottom:

1. **Status line**: name, and what they are now (table below).
2. **Countdown**: time to the next Rotation with the board's caption; in Deathmatch, the time left in the Round.
3. **Announcement**: the board's announcement, when there is one (Zones, PAUSED, Safe period).
4. **Target**: the photo, or a "no photo" box, and the name.
5. **Kills** this Round. Hidden when there is no Round.
6. **Show my code**, large, always reachable without scrolling.
7. **Messages**, newest first, each with its time. One less than a minute old, by the server's time, is highlighted.

The first row that fits decides. So in a Round a dead player always reads Down or NPC, whatever the phase, and a waiting player gets the phase's own row outside In play.

| Situation | Status | Target shown |
| --- | --- | --- |
| No Round, or Ended | Waiting for the next Round | No |
| Dead, Deathmatch | Down: report to HQ | No |
| Dead, Battle Royale | NPC | No |
| On the Roster, not in this Round | In from the next Round | No |
| In play, alive | In play | Yes, or "No Target until the next Rotation" when alone in a loop |
| In play, waiting (Returned, revived or late joiner) | In at the next Rotation | No |
| Paused, Safe period, Wrap-up | That phase: nobody is fair game | No |
| Final arena | Every survivor is fair game | No |

- The view holds only this player's own data and what the public TV board already shows. It never says who hunts them.
- **Connection lost**: after a failed poll (no answer, or a status the page does not expect, such as a 5xx) the page keeps the last view, says "Connection lost. This may be out of date." and keeps polling.
- **401**: the page drops everything and shows "You're signed out. See HQ for a new link." One exception: a scan opened in a browser that is not signed in has its own screen (Scanning), which wins.
- **Screen**: the page asks for a screen wake lock while visible, and again each time it becomes visible. Where that is missing or refused, nothing else changes.
- Page wording not in the catalogue is a draft in the Handler voice, for the user to review.

### Photos

- `GET /api/play/photo/:entryId` returns the JPEG only for the player's own entry, or for the entry of their Target at that moment. Anything else is a 404. The entry ID in the path means a photo can never appear under another Target's name just after a Rotation.
- The page removes the photo when the Target changes or goes.
- Saving and screenshots cannot be blocked. The organisers' photo consent must cover it.

## Show my code

- `POST /api/play/code` runs the existing `showMyCode`. The answer is either `{ refusal }` or `{ caption, qr, expiresAt }`, `qr` being the PNG as a data URL.
- The code fills the screen with its caption and a 2-minute countdown, on a white background. It closes on a tap, when it expires, or when the player is dead. A message that arrives while it is open shows under the code, so a refused scan is seen.
- `showMyCode` picks the link from the mint-time Hitman, for owners of both kinds:

| Mint-time Hitman | Link in the QR code |
| --- | --- |
| On Telegram, or none | `https://t.me/<bot_username>?start=<token>` |
| On the Portal | `<PUBLIC_BASE_URL>/play#scan=<token>` |

- If a Telegram link is needed and the bot's username is not known yet, the Portal player is told to try again in a minute or go to HQ, and nothing is minted. The same refusal is given if a Portal link is needed and `PUBLIC_BASE_URL` is missing.

## Scanning

A Portal Hitman scans with the phone's camera app, which opens `/play#scan=<token>`.

1. The page posts the token to `POST /api/play/scan` at once, and removes it from the address bar once the server has answered.
2. The service runs the existing `scan` with the session's player, `scannerChatId: null`, and its own clock for both `tapAt` and `now`. The check order, refusals and Kill are unchanged. "Scan arrived late" cannot happen here.
3. The answer carries the scanner's own message texts, shown at the top of the game screen, but not a new Target's: that would be out of date after the next Rotation, and Target and Messages show it. The other phone hears through its own channel.

| Case | Result |
| --- | --- |
| The post fails or times out (10 seconds) | "That scan didn't get through", with **Try again** and "or take them to HQ". The page never retries by itself. A reload before an answer posts the token again, but a code dies 2 minutes after it was made, so a pull is not recorded long after it happened |
| A retry of a scan that did record | Answered "✅ That one is already on the record, 47." (a draft), not "That code is dead". `scan` itself answers this, for Telegram players too. It is recognised by a used code whose Hitman is this player. Nobody is messaged again. It still reads so after a Revive has struck that Kill: accepted |
| Not signed in | Nothing is recorded. "This browser isn't signed in. If they're your Target, take them to HQ.", with **Open in Telegram**, the same token's Telegram link, for a Telegram player. This screen wins over "You're signed out". The 401's body carries `botUsername`, or null when it is not known yet; then the text shows alone |
| A Portal player scans a Telegram link | Telegram's own web page opens and nothing is recorded. They were not that code's Hitman, so no Kill is lost |
| A Telegram player opens a Portal link and taps Open in Telegram | The bot refuses it as usual, because they are not that code's Hitman |

HQ entry stays the fallback for everything else.

## Admin panel

- The Roster's **Telegram** column becomes **Account**, and shows "Portal" for a Portal player.
- Ask again on a Portal player asks: "Cancel <name>'s Portal link? They will need to scan a new one."
- **Whistle reminder**: "6 Portal players won't be buzzed: whistle", counting the Portal players on the Roster. It is a line of text beside the **Pause** button, which stays one press with no confirm step, and a line in **Broadcast**'s existing confirm step. Nothing is shown when there are none.
- `/api/admin/state` gives `portal: true` on Portal players' Roster rows and on the entries they hold. It never carries a `portalKey`.

### Changing between Telegram and the Portal

Between Rounds, a GM presses Ask again on the player and shows them the other QR code on the desk page. Mid-Round this also works, but the player loses their place in the ring, joins as a late joiner, and starts from zero Kills because they are a new player to the engine.

## Operations

- **Registration**: use the camera app, not another QR app and not a private window. Tell the player to keep the page open and to look at every Rotation.
- **Whistle**: "stop and look at your phone". For a Pause, a Zone warning and closing, the Safe period, the Final arena, and the end of play. A GM watching the TV board gives it for the events nobody presses a button for.
- **Telegram down, service up**: Portal players play on. A code for a Telegram Hitman goes to HQ.
- **Service down**: the night-game outage procedure, unchanged.
- **After camp**: also delete the `portalMessages` collection. The keys go with `namelist`.

## Release

The game is not live, so the new version replaces the deployed one. The deployed service may still hold real names, photos and joined players.

- **No migration.** Every new field is optional and every new collection starts empty. Existing players, claims and photos are not rewritten.
- **Test away from the deployed system**: the Firestore emulator and a throwaway bot token. Running locally with the real bot token takes the bot away from the deployed service.
- **Deploy** with no Round running, and well before the night. Check that Telegram play works first: the bot answers, and the panel and board load.
- **Check on the deployed service**: add two spare Namelist entries, join one on each phone, check the wake lock, and remove both players at the end. The entries stay, since the panel has no delete. A scan is checked in a short test Round, but a Round messages everyone on the Roster: look at the panel's Roster first, and start one only if nobody real has joined, or they have been told.
- **Rollback**: go back to the previous Cloud Run revision. The Portal page is gone, and Portal players cannot see their Targets, until the fix is deployed.

An agent never deploys, and never touches the deployed service, its database or its bot.

## Testing

Automated, in the style of the existing tests (stand-ins for the stores, a stubbed Telegram API, emulator tests that skip without `FIRESTORE_EMULATOR_HOST`). The cases that matter most:

- Portal messages never reach the Telegram queue, and Telegram players' messages are unchanged.
- The link in a code follows the mint-time Hitman, for all four pairings.
- A cleared, missing or empty key matches nothing, and a cleared one ends the session. A restart signs nobody out. A photo is refused for anyone but the player and their current Target. No key appears in any admin or player response.
- A new join leaves only its own reply in the player's messages.
- A repeated scan by the same Hitman does not count twice or read as a failure.

On real phones, one iPhone and one Android, with nothing here tested so far:

1. The camera app opens the personal link and later a scan in the same signed-in browser.
2. Kills Portal to Telegram, Telegram to Portal, and Portal to Portal.
3. A dim screen in the dark, since a Portal link is longer than a Telegram one and its QR code may be denser.
4. The screen stays awake (this needs HTTPS, so it is checked on the deployed service).
5. The page after 10 minutes in the background.

If check 1 fails on a kind of phone, players with that phone join on Telegram or play through HQ entry.

## Tickets

| # | Ticket | Blocked by |
| --- | --- | --- |
| 01 | Portal players in the engine, store and message delivery | |
| 02 | Personal link, session and joining | 01 |
| 03 | Game screen | 02 |
| 04 | Show my code on the Portal, and the link by Hitman | 03 |
| 05 | Scanning on the Portal | 04 |
| 06 | Admin panel: Portal labels, Ask again and whistle reminders | 02 |
| 07 | Runbook, night-game spec and test checklist | 05, 06 |
| 08 | Two-phone check, local (manual) | 07 |
| 09 | Deploy the new version (manual) | 08 |

## Open questions

1. **Photo consent** (organisers): does it cover a photo on a web page, where saving cannot be blocked? Settle before release.
2. **Page wording**: drafts, for the user to review in ticket 08.
3. **Whistle signals** (GMs): agree them before the night.
