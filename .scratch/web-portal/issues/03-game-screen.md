# Game screen

Type: task
Status: resolved
Blocked by: 02

## Goal

A joined Portal player sees the game on one page: what they are now, the countdown, their Target with a photo, their Kills, and the bot's messages. It updates itself every 3 seconds and is readable on a phone in the dark.

## Scope

Rules in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). Ticket 02 made the page, the session and the first `GET /api/play/state` and `GET /api/play/photo/:entryId`; ticket 01 put `portalMessages` in the live cache.

**Agents never call the real Telegram API, touch the deployed database or deploy.**

### The view

New pure function `playerView(state: LiveState, playerId: string, now: number)` in `src/engine/playerView.ts`, with an exported `PlayerView` type. It holds:

- `name` and `status`, from the table below.
- `timerEndsAt`, `caption`, `roundEndsAt`, `roundTimeLeft`, `announcement` and `serverTime`, from `boardView(state, now)` (`src/engine/board.ts`). Pick these fields; do not pass the whole board view on.
- `target`: `{ name, entryId, photoAt }` or null. The Target is `targetOf(loopOf(round, playerId), playerId)` (`src/engine/ring.ts`), so a Top ring player gets the one in their own loop. `photoAt` comes from the Target's entry in `state.namelist`, null when there is none.
- `inPlay`: true only on the "In play" row, so the page can say "No Target until the next Rotation" when `target` is null.
- `dead`: true on the two dead rows. Ticket 04 closes the code screen on it.
- `kills`: `killsOf(state, playerId)` (`src/engine/death.ts`), or null when there is no Round or it is Ended, since the count is this Round's.
- `messages`: this player's `portalMessages`, newest first.

The first row that fits decides:

| # | Situation | Status | Target |
| --- | --- | --- | --- |
| 1 | No Round, or Ended | Waiting for the next Round | No |
| 2 | Dead, Deathmatch | Down: report to HQ | No |
| 3 | Dead, Battle Royale | NPC | No |
| 4 | No participant, or a `removed` one | In from the next Round | No |
| 5 | Round In play, participant `alive` | In play | Yes, or null when alone in a loop |
| 6 | Round In play, participant `waiting` (Returned, revived or late joiner) | In at the next Rotation | No |
| 7 | Paused, Safe period, Wrap-up | That phase, and that nobody is fair game | No |
| 8 | Final arena | Every survivor is fair game | No |

So a dead player reads Down or NPC in every phase, and a waiting player gets the phase's own row (7 or 8) outside In play.

Row 5 needs the participant's state as well as the ring: they come from separate listeners, so for a moment a dead player can still be in the cached ring, and must not see a Target.

The view never says who hunts the player, and holds nothing about others beyond the Target and what the public TV board shows.

### Routes (`src/web/app.ts`)

- `GET /api/play/state`: for a player on the Roster, `{ joined: true, ...playerView(...) }`. The not-joined, 401 and 409 answers stay as ticket 02 made them. It reads only the live cache.
- `GET /api/play/photo/:entryId`: also serves the entry of the player's Target at that moment. Take it from `playerView(...).target`, so the photo and the screen follow one rule: no Target shown, no photo. Anything else is still a 404.

### Page (`web/play.tsx`)

It replaces ticket 02's plain joined screen. From top to bottom:

1. **Status line**: name and status.
2. **Countdown**: time to `timerEndsAt` with `caption`, stopped as on the board when null. In Deathmatch also the time left in the Round (`roundEndsAt` counting down, or the fixed `roundTimeLeft`). Use `timeLeft` and `mmss` from `web/countdown.ts` with the server-time offset, as `web/board.tsx` does, so a phone with a wrong clock still counts right.
3. **Announcement**, when there is one.
4. **Target**: the name, and the photo from `/api/play/photo/<entryId>?t=<photoAt>` or a "no photo" box. Key the image by entry, so it goes at once when the Target changes or goes, and an old photo never sits above a new name. A photo that fails to load shows the box, and is asked for again after the next good poll: otherwise one lost request hides it for the whole Rotation.
5. **Kills** this Round, when not null.
6. **Messages**, newest first, each with its time. Line breaks are kept, and the text is shown as text, never as HTML. `hhmm` in `web/admin.tsx` already formats a time: move it to `web/countdown.ts` and import it in both. A message is highlighted while its `at` is less than a minute before the server's time (this browser's clock plus the offset), on the first load too.

Behaviour:

- Keep ticket 02's polling (only while visible, and at once on becoming visible). Each request times out, as the board's does.
- **A failed poll** (no answer, or any status but 200, 401 and 409): keep the last view with its countdown running, say "Connection lost. This may be out of date." and keep polling. The next good answer clears it.
- **401**: drop everything, the photo and messages included, and show "You're signed out. See HQ for a new link."
- **Wake lock**: ask for `navigator.wakeLock` (`'screen'`) while visible, and again each time the page becomes visible. Where it is missing (plain HTTP has none) or refused, nothing else changes and nothing is shown.
- Large text, dark background, no sideways scrolling at 360 px wide.

Wording not in the spec or the catalogue is a draft in the Handler voice, for the user to review.

## Not in scope

- The Show my code button and the code screen: [ticket 04](04-show-my-code-and-links.md), which places the button so it is reachable without scrolling.
- Scanning and its results: [ticket 05](05-scanning-on-the-portal.md).
- Push notifications, sound or vibration, a service worker.
- Trying to block screenshots or saving of a photo.
- The TV board and `boardView` itself.

## Spec sections

In [spec.md](../spec.md): Game screen; Photos; Messages (the listener).

## Acceptance

- [x] `playerView` tests, one per row of the table, with the status and whether a Target shows. Include: dead in a Pause, in Wrap-up and in the Final arena still reads Down or NPC; `waiting` reads "In at the next Rotation" In play, and that phase's row in a Pause, the Safe period, Wrap-up and the Final arena; alone in a loop is `inPlay` with a null `target`; dead but still in the cached ring shows no Target.
- [x] `playerView` test: in a split Deathmatch (`topCount`) the last player of the Top ring gets the first of the Top ring as Target, not the first of the rest.
- [x] `playerView` test: with four players in the ring, the view's JSON holds neither the name nor the ID of the player's Hitman, and holds no `topKills`.
- [x] `playerView` test: the countdown fields equal `boardView`'s In play, Paused and in the Safe period; `kills` includes Bonus Kills and is null between Rounds; messages are newest first, and another player's never appear.
- [x] Route test: the state of a joined player is the view, `no-store`, with no `portalKey`; a player not yet joined still gets ticket 02's answer.
- [x] Photo route test: the Target's photo is a 200; the player's Hitman's and any other entry's are a 404; after the ring changes, the old Target's is a 404 and the new one's a 200; while Paused the Target's is a 404 and the player's own still a 200.
- [x] Chrome, device mode at 360 px, against a stand-in or the emulator with a throwaway bot token: the page In play, dead, Paused and between Rounds; a Rotation swaps name and photo together; a new message is highlighted and loses that after a minute, also with the device's clock an hour wrong; stopping the server shows "Connection lost" with the last view, and starting it clears that; Ask again shows the signed-out page with the photo gone.
- [x] CHANGELOG line under Unreleased, Added.
- [x] Existing tests still pass (`npm run build` and `npm test`).

## Comments

- 2026-12-29, built:
  - `src/engine/playerView.ts`: `playerView` and `PlayerView`, with tests. `target.entryId` is null for a Target with no Namelist entry, who still shows by name.
  - `src/web/app.ts`: the joined state is the view, and the photo route also serves the Target's entry.
  - `web/play.tsx`, `web/style.css`: the game screen, "Connection lost" over the last view on every polled screen, and the wake lock. `hhmm` moved to `web/countdown.ts`.
  - Browser checks: headless Chrome at 360 x 640 and 360 x 560, driven by a script, against `createApp` with an in-memory game, the browser's clock an hour slow. The wake lock was asked for once on load; whether a real phone stays awake is for tickets 08 and 09.
  - Room for ticket 04's button: at 360 x 560 the screen down to Kills ends at 463 px in Deathmatch with a two-line Target name. With a four-line Zone announcement in Battle Royale it ends at 546 px, so the button must be fixed to the bottom of the screen, not placed in the flow.
  - Drafts for the user to review: "Paused: nobody is fair game" (and the same for "Safe period" and "Wrap-up"), "Kills: 2", "43:20 left in the Round" (the board's words).
- 2026-12-29, after review:
  - `web/play.tsx`: the wake lock is also asked for on a tap (`pointerup`) while none is held, since an iPhone may refuse one no tap asked for. "Connection lost" no longer shows above a line of text such as "You're signed out". Both checked in headless Chrome, with the first request refused by a stand-in; no iPhone was used.
  - `src/store/live.ts`: `ready` also waits for `config/current` and the first Round and participants snapshots of the Round it names, so the first poll after a restart mid-Round does not say "Waiting for the next Round". With an emulator test. The bot and the send queue only wait longer.
