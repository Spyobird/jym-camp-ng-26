# TV board: timer, top Kills, Deathmatch states, connection loss

Type: task
Status: resolved
Blocked by: 23

## Goal

The TV board at `/board` shows the Rotation timer, the top 8 Kills and every Deathmatch state, counts down in the browser, rides out a lost connection by itself, and never shows who hunts whom or who is dead. The service serves the board and the admin panel from an in-memory copy of the current Round kept fresh by a Firestore listener.

## Scope

Vocabulary is in [GLOSSARY.md](../../../GLOSSARY.md); the rules are in [spec.md](../spec.md).

**Conventions this ticket relies on** (from the ticket plan):

- Code layout: `src/engine/` pure rules (no Telegram, Firestore or clock imports; time is passed in), `src/store/` Firestore access, `src/web/` Hono routes, `web/` the React app with the `admin` and `board` entry points. The board page is `/board`, its JSON is `GET /api/board`. `/board` is open, no passcode (default from [Walking skeleton](18-walking-skeleton.md)).
- Data model names: `round.currentRotation`, `anchorAt`, `anchorRotation`, `endsAt`, `pausedAt`, `state`; participants under `rounds/{id}/participants` with `kills`; deaths under `rounds/{id}/deaths`; `config/current.currentRoundId`.
- Countdown arithmetic comes from `src/engine/clock.ts` ([Rotation clock, phase transitions and control availability](20-round-clock-and-phase-rules.md)): the countdown end is `tickTime(currentRotation + 1)`.
- **The board is computed, not stored.** The spec's data model has a denormalised `round.board` field; the plan replaces it. The board view (mode, announcement, timer end, caption, top 8, "final" mark, and the Battle Royale slots) is computed at request time from the cached state by one pure function of `(cached state, now)`. No other ticket maintains a `board` field. Later tickets ([Battle Royale Round](35-battle-royale-round.md), [Battle Royale Zones](36-battle-royale-zones.md), [Final arena triggers and the Safe period](37-safe-period.md), [Final arena](38-final-arena.md)) add their rows to this function, so give it room for them.

**Live updates cache** (spec, Live updates, proposed):

- The service keeps a Firestore listener on `config/current`, the current Round document, its participants and deaths, and on `players`. It follows `currentRoundId` when a new Round starts.
- `GET /api/board` and `GET /api/admin/state` are both served from that in-memory copy, so a poll costs no Firestore reads. Switch the admin state route built in [Join in the bot and see the Roster on the admin panel](21-join-and-roster.md) to read from the cache.
- The cache also holds the most recently ended Round, for the result view between Rounds.
- Writes still go through `runCommand` in Firestore; the listener brings them back into the cache whichever instance wrote them.

**`GET /api/board`** returns the computed view plus:

- the countdown end as an absolute time (`tickTime(currentRotation + 1)` while the clock runs), or none when the clock is stopped;
- in Deathmatch, the Round end time `endsAt` (absolute) while In play, or the time left as a fixed value while the clock is stopped;
- the server's current time.

**Browser behaviour:**

- Correct for the TV laptop's clock: offset = server time minus the browser's time when the response arrived; count down to the end time locally using that offset, so a wrong laptop clock still shows the right time.
- Re-fetch every 3 seconds.
- On a failed fetch, keep counting down from the last end time received and show a "connection lost" mark. When a fetch succeeds again, clear the mark and update, with no reload by hand.

**Layout** (clock-first):

1. Top strip: the mode name ("Deathmatch" or "Battle Royale"); a slot for the Zone list in Battle Royale (filled by [Battle Royale Zones](36-battle-royale-zones.md)).
2. Main area, left and larger, top to bottom: the announcement slot, the Rotation timer, the timer caption ("until the next Rotation" or "clock stopped"; "until the Final arena" is added by [Final arena triggers and the Safe period](37-safe-period.md)). The timer is the biggest thing on the board and keeps the same place and size in every state. The announcement slot is reserved space above it: an announcement never moves or shrinks the timer and never covers the screen.
3. Side column, right: a slot for the Battle Royale count alive (filled by [Battle Royale Round](35-battle-royale-round.md)); "Top Kills" with the top 8 players, each name with its Kill count, marked "final" once the scoreboard is frozen.
4. Deathmatch: the time left in the Round beside the Rotation timer.

**Deathmatch states** (TV board, By Round state):

| State | Announcement slot | Timer | Side column |
| --- | --- | --- | --- |
| In play | empty | counts down to the next Rotation, caption "until the next Rotation" | top 8 Kills; Round time left counts down |
| Paused | "PAUSED" | stopped, caption "clock stopped" | unchanged; Round time left stopped |
| Wrap-up | "Round over, results soon" | stopped, "clock stopped" | top 8 as recorded |
| Result confirmed | the result (see Open questions for the wording) | stopped, "clock stopped" | top 8 marked "final" |

- Render each state from fixture Round documents, so this ticket does not wait for [Pause and Resume](31-pause-and-resume.md) or [Wrap-up (time limit, End Round now) and Confirm result for Deathmatch](30-wrap-up-and-confirm.md).
- The Deathmatch scoreboard is marked "final" once the Round is Ended (spec: the scoreboard freezes "at the end of any Round"). The board always shows the recorded Kill counts, so a Kill credited later by HQ entry or Change puller still appears, even under "final".
- An announcement belongs to the Rotation it was made in and is derived from state, so it clears by itself at the next tick (default, see Open questions).

**Never shown** (spec, TV board, Never shown):

- any dead, jailed, waiting or NPC status against a name;
- who was killed: no Kill feed, no victim's name;
- who hunts whom;
- the whole Roster: only the top 8 by Kills;
- the names of Final arena survivors.

The pages should look good, not bare (spec, Admin panel, Screen layout).

## Not in scope

- The Battle Royale count alive and the BR result view: [Battle Royale Round: setup, NPCs, living count, last one standing](35-battle-royale-round.md).
- The Zone list and Zone announcements: [Battle Royale Zones: warnings, closures, Close early, Hold](36-battle-royale-zones.md).
- The Safe period view and the "until the Final arena" caption: [Final arena triggers and the Safe period](37-safe-period.md).
- The Final arena view: [Final arena: arena deaths and confirming the winner](38-final-arena.md).
- Producing the Wrap-up and the confirmed result: [Wrap-up (time limit, End Round now) and Confirm result for Deathmatch](30-wrap-up-and-confirm.md). Producing a Pause: [Pause and Resume](31-pause-and-resume.md). This ticket only renders them.
- WebSockets: none (spec, Architecture, Web pages).

## Spec sections

In [spec.md](../spec.md):

- TV board (all subsections; the Battle Royale rows belong to the tickets above)
- Live updates
- Architecture: Web pages; Proposed data model (`rounds`, `participants`, `deaths`, `config/current`)
- Round lifecycle and the Rotation clock: The clock
- Operations on the night: Before each Round (board showing and connected); Venue-link drop procedure, step 3

## Acceptance

- [x] Unit tests for the pure board view function on fixture states: In play, Paused, Wrap-up, Result confirmed, before the first Round, and between Rounds.
- [x] Unit test: the top 8 is ordered by Kills, cut at 8, ties ordered by name.
- [x] Unit test: the view carries no participant state, no death, no victim name and no ring data; a fixture with dead and waiting players produces no field that reveals them.
- [x] Unit test: in Deathmatch while Paused, Round time left is fixed at `endsAt - pausedAt`.
- [x] Unit test for the browser countdown: with a browser clock 10 minutes off, the displayed time matches the server's countdown.
- [ ] Integration test against the Firestore emulator: a write to a participant's `kills` shows in `/api/board` within one listener update, and `/api/board` makes no Firestore read per request.
- [ ] Manual, localhost: start a Deathmatch Round; the board shows the mode, the timer counting down "until the next Rotation", the Round time left, and Top Kills. ([test-checklist.md](../test-checklist.md) line 27, board half. The "count alive" part of that line will not pass: see Open questions.)
- [ ] Manual, localhost: after a scan Kill, the board's Kills go up within a few seconds and no victim is named anywhere (line 29, board half).
- [x] Manual, localhost: stop the service while the board is open; the timer keeps counting and "connection lost" shows. Start it again; the mark clears and the board updates with no reload.
- [x] Manual, localhost: the timer stays the same size and place across In play, Paused and Wrap-up.

## Open questions

- **Admin 4, board between Rounds** (default to build; the user may overturn it): before the first Round, a holding screen with the title "Night Game" and "clock stopped"; after Confirm result, the last Round's result until the next Start. (The title text is a default, not in the spec.)
- **Admin 5, announcement lifetime** (default): an announcement shows for the Rotation it belongs to, derived from state, so it clears at the next tick.
- **Admin 6, Deathmatch count alive** (build to the spec's reading): the count alive is Battle Royale only. Checklist line 27 expects a count alive in Deathmatch; that part of the line will not pass unless the user decides otherwise.
- **Admin 7, Kills credited after the freeze** (build to the spec's reading): the board shows recorded counts under "final".
- **Admin 3, board access** (default from [Walking skeleton](18-walking-skeleton.md)): `/board` is open.
- **Top 8 details** (defaults, not in the spec; the user may overturn them): players with equal Kills are ordered by name so the list is stable; only players with at least one Kill are listed, so the board does not show eight names with 0 at the start; a removed player's Kills stay on the list, matching the result default in [Wrap-up (time limit, End Round now) and Confirm result for Deathmatch](30-wrap-up-and-confirm.md).
- **Deathmatch result announcement** (default, not in the spec; the spec says only "DM: the top Kills / winner" and that wording follows the bot's message set): "Round over. Most Kills: Cal W, 7", naming every player who shares first place.

## Comments

Pure view: `boardView(input, now)` in `src/engine/board.ts`; listener cache: `liveCache(db)` in `src/store/live.ts`; browser countdown math in `web/countdown.ts`. Built without the Firestore emulator (Java here is 1.8).

Not verified:
- **Firestore listener code never run** (`liveCache`). The emulator test (kills write shows in `/api/board`; no `db.doc`/`collection`/`getAll`/`runTransaction` call per request) is written and skips without the emulator: `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store`. Unticked.
- **Manual lines 27 and 29 (board halves) not run**: they need the emulator and Telegram. Seen in Chrome against an in-memory stand-in cache instead: In play, Paused, Wrap-up, Result confirmed and the holding screen; the timer kept the same box (top 357px, height 272px, font 271.8px) in every state; stopping the server showed "connection lost" while the timer kept counting, and restarting it cleared the mark and showed the new state with no reload. Those two manual boxes are ticked on that check.

Decisions for later tickets:
- `BoardView` = `{ mode | null, announcement | null, timerEndsAt | null, caption, roundEndsAt | null, roundTimeLeft | null, topKills: {name, kills}[], final, serverTime }`. `GET /api/board` returns it as is. Battle Royale tickets add their fields and rows to `boardView` (count alive, Zones, Safe period caption, Final arena).
- `createApp` now takes `cache: Live` (`{ state(): LiveState }`, where `LiveState = Game & { roundId?, names, deaths }`). `/api/admin/state` and `/api/board` read only the cache. `names` holds every player with a name (removed players too, for the Top Kills); `roster` holds Roster players with `chatId`. `deaths` is cached as raw `DocumentData` until ticket 27 defines a Death type.
- Between Rounds the cache's `round` is the last Round (Ended), since `config/current.currentRoundId` still points at it. On a switch to a new Round the cache clears the Round until the new snapshots arrive (a moment of the holding screen / No Round).
- The cache is empty for a moment after boot, and lags a write by one listener update. So the admin panel's refresh right after a GM action may still show the old state for one poll; refusals are still decided in `runCommand` against Firestore.
- `Round.pausedAt?: number` added to the Round type; ticket 31 must set it on Pause (the board's fixed Round time left is `endsAt - pausedAt`).
- Top 8: only players with at least one Kill; ties by name (`localeCompare`). Result announcement: "Round over. Most Kills: Ben K and Cal W, 5" (`Intl.ListFormat`), or "Round over. No Kills." when nobody scored (not in the spec).
- The admin Round bar still counts on the laptop clock (no `serverTime` in `/api/admin/state`); it now shares `mmss` from `web/countdown.ts`.
- A board fetch times out after 3 seconds, so a hung venue link shows "connection lost" instead of waiting on the browser's own timeout.
