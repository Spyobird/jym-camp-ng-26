# Wrap-up (time limit, End Round now) and Confirm result for Deathmatch

Type: task
Status: resolved
Blocked by: 24

## Goal

A Deathmatch Round stops at its time limit or when a GM presses End Round now, and enters Wrap-up, where HQ can still enter and correct deaths. A GM's Confirm result fixes the ranking, announces it, ends the Round and locks it.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md).

**Conventions this ticket relies on**
- Clock values come from `src/engine/clock.ts` and phase changes from `nextPhase` in `src/engine/phase.ts` (both from [Rotation clock, phase transitions and control availability (pure)](20-round-clock-and-phase-rules.md)); control visibility from `availableControls` in the same ticket. The server re-checks.
- Every control and the driver's transitions run through `runCommand` in `src/store/` (from [Set up and start a Deathmatch Round: Rotation zero and first Targets](23-start-deathmatch-round.md)): one Firestore transaction that re-checks the Round's state, calls a pure engine function, and gets back either a refusal (reason plus current state) or writes plus outbound messages, sent through the send queue. A second GM's stale press (a second End Round now, a second Confirm result) is refused with the current state shown.
- Data names: `round.endsAt` is the spec's `endTime`, `round.currentRotation` its `lastFiredIndex`. `round.wrapUpReason` is `time limit`, `end Round now` or `last alive`.
- "Everyone" means every Roster player in any state, dead included.
- Message text lives in `src/bot/messages.ts`.

**Entering Wrap-up by time limit** (in the driver from [Rotation driver: ticks every five minutes with new Targets](24-rotation-driver.md)):
- A Deathmatch Round In play with `now >= endsAt` enters Wrap-up at once, mid-Rotation if need be, `wrapUpReason` = time limit.
- No tick fires at or after `endsAt`: check the end before firing a due Rotation. (The spec's driver pseudocode runs the Rotation step first; with a time limit that is a multiple of five minutes, such as 45, that would fire a tick exactly at `endsAt`. The rule wins.)
- At boot, if `endsAt` passed while the service was down, enter Wrap-up instead of firing the collapsed tick.
- `endsAt` is moved later by Resume ([Pause and Resume](31-pause-and-resume.md)); a Paused Round never reaches it.
- The transition is guarded in its transaction like the Rotation step, so two overlapping revisions enter Wrap-up once.

**End Round now**
- Offered In play, Paused, Safe period and Final arena; not in Wrap-up. One confirm tap.
- Enters Wrap-up, `wrapUpReason` = end Round now. From Paused, clear `pausedAt`.
- A Deathmatch Round ended early is ranked by the Kills recorded. There is no void.

**On entering Wrap-up** (any reason)
- Nobody holds a Target and no tick fires. The ring's membership is still kept up to date by deaths and Removes, but no Target is sent.
- Every scan is refused (check 4 in [Death by scan: checks, Kill, ring repair, refusals on both phones](27-scan-kill.md)); Show my code is refused ([Show my code: mint a one-use QR code](26-show-my-code.md)). Both follow from the phase; check they do.
- HQ entry, Change puller, Revive and Remove stay open; Pause and Returned are not offered (availability table).
- A player who finishes joining now is Not in this Round ([Late joiners and Remove during a Round](32-late-joiners-and-remove.md)).
- Message to everyone:
  `⏹ Time. Stand down. If your sash was pulled and never scanned, report to HQ now. Results soon.`
- The TV board shows "Round over, results soon"; it renders this from the Round state ([TV board: timer, top Kills, Deathmatch states, connection loss](25-tv-board.md)).

**Confirm result** (Wrap-up; the Final arena is added by [Final arena: arena deaths and confirming the winner](38-final-arena.md))
- One button, one confirm tap.
- Fixes the result into `round.result`: the Deathmatch ranking by Kill count, most Kills first. Equal Kills share a position number; the next position skips (1, 2, 2, 4) (default, not in the spec). Removed players keep their place and their Kills stay counted. Kills are the Round's death records crediting each player.
- Sets the Round to Ended and clears `config/current.currentRoundId`. The panel returns to No Round. Every death and Kill is locked: every control on an Ended Round is refused, and it cannot be reopened.
- Keep a way to find the last Ended Round for the Last result area and the board (for example a `lastRoundId` in `config/current`; default, not in the spec's data model).
- Result message to everyone, ranked lines for the top 3 positions (ties may make more than three lines), then the recipient's own count (0 if none):
  `🏆 Round over.`
  `1. Cal W, 7`
  `2. Ana L, 5`
  `3. Dee M, 4`
  `Your count: 5.`
- After that the bot sends nothing more about the Round.

**Panel and board**
- Last result area on the panel between Rounds: the confirmed ranking of the previous Round, viewable until the next Start.
- `/api/board` carries the result so the board's Result confirmed view (top 8 by Kills, marked final) can render it; the view itself is 25's.

**Between Rounds**: the next Start begins fresh (Kills at zero, everyone In ring, a fresh ring); only the Roster carries over. Start already does this in [Set up and start a Deathmatch Round: Rotation zero and first Targets](23-start-deathmatch-round.md); prove it with a test.

## Not in scope

- Battle Royale result, the winner and "no winner", and Wrap-up by last alive: [Battle Royale Round: setup, NPCs, living count, last one standing](35-battle-royale-round.md).
- Confirm result in the Final arena: [Final arena: arena deaths and confirming the winner](38-final-arena.md).
- Rendering the board's Wrap-up and Result confirmed views: [TV board: timer, top Kills, Deathmatch states, connection loss](25-tv-board.md).
- Moving `endsAt` on Resume: [Pause and Resume](31-pause-and-resume.md).

## Spec sections

In [spec.md](../spec.md):
- Round lifecycle and the Rotation clock: The clock (Deathmatch end); Missed Rotations (Deathmatch `endTime`); Stopping play; Wrap-up; Confirm result; Between Rounds
- Domain model: Round (phase table and transitions); Wrap-up; Result
- Deathmatch rules: End of play; Result
- Pause and outages: No void
- Admin panel: Control availability; End Round now; Wrap-up and Confirm result; Screen layout (Last result)
- Message catalogue: Stops and endings (Wrap-up; Result, Deathmatch)
- TV board: By Round state (Wrap-up and Result confirmed rows)
- Architecture: Rotation clock and timed work

## Acceptance

- [x] Unit test: with a 45-minute limit, no Rotation fires at `endsAt`; the Round enters Wrap-up at `endsAt`, mid-Rotation if the limit is not on the grid.
- [x] Unit test: at boot with `endsAt` in the past, the Round enters Wrap-up and no collapsed tick fires.
- [x] Unit test: End Round now is refused in Wrap-up and accepted In play and Paused; a second press is refused as stale.
- [x] Unit test: ranking with ties (1, 2, 2, 4), a removed player keeping their place, and the bot's lines for the top 3 positions plus "Your count".
- [x] Unit test: every control is refused on an Ended Round.
- [ ] Integration test (emulator): two GMs press Confirm result at once → one result, one set of messages.
- [ ] Integration test: after Confirm result, a new Start gives everyone zero Kills.
- [ ] Manual, localhost (a short time limit is fine), [test-checklist.md](../test-checklist.md) line 44: time limit runs out → everyone gets the Wrap-up message, no Targets; HQ entry and Change puller still work.
- [ ] Manual, line 45: GM confirms the result → most Kills wins, everyone gets the result with their own count, and no control changes anything after.

## Open questions

- **Ties and removed players in the result** (spec Open questions, engine 10, admin 8, bot 17): build to this default: rank by Kills descending; equal Kills share a position number; removed players keep their place with their Kills counted; the bot shows the top 3 positions plus `Your count`; the board shows the top 8. A default the user may overturn.
- **End Round now while Paused and in the Final arena** (engine 11): build to the spec's reading: allowed. A default the user may overturn.

## Comments

Built without the Firestore emulator (Java here is 1.8) and without Telegram. Pure commands in `src/engine/wrapUp.ts`: `enterWrapUp(game, 'time limit' | 'end Round now', now)`, `confirmResult(game)`, `rankDeathmatch(game)`; messages `wrapUp()` and `resultDeathmatch(lines, ownKills)` in `src/bot/messages.ts`. The driver's end check is in `driverPass` (`src/driver.ts`), before the Rotation check. Routes `POST /api/admin/end-round-now` and `POST /api/admin/confirm-result` (409 `{ error }` on refusal); `/api/admin/state` carries `lastResult`. Panel: both controls under the Round bar with one confirm tap; the Last result area lists the ranking.

Not verified:
- **Firestore code never run.** The emulator test (two GMs Confirm at once, one result and one set of messages; then a new Start gives everyone zero Kills) is in `src/store/rounds.test.ts` and skips without `FIRESTORE_EMULATOR_HOST`; both integration boxes stay unticked. The same races pass against in-memory stand-ins (driver and route tests). The zero-Kills half also rests on participants living under `rounds/{roundId}` and Start writing every participant fresh (already unit-tested in `round.test.ts`).
- The live cache now follows `currentRoundId ?? lastRoundId` (`src/store/live.ts`), so between Rounds the board and the panel see the last Ended Round. Not run against Firestore.
- Manual lines 44 and 45 not run (need Telegram). The panel builds; not looked at in a browser.

Decisions for later tickets:
- **Confirm result clears `config/current.currentRoundId` by writing `null`** and sets `lastRoundId`. `Config.currentRoundId` is `string | null`. `runCommand` then reads no Round, so every control on the Ended Round sees No Round. Use `null` (not `undefined`) to clear a field in a merge write: `pausedAt` is cleared the same way (End Round now from Paused writes `pausedAt: null`); `Round.pausedAt` is `number | null`, and the board checks `pausedAt != null`.
- `round.result` = `ResultLine[]` = `{ playerId, name, kills, position }` for every participant, removed included, most Kills first, ties by name, shared positions with skips (1, 2, 2, 4). Names are fixed at Confirm.
- `Game.names` (every player's name, on the Roster or not) is filled by the store read, which now reads all `players` and filters the Roster in code. Used to name a removed player in the result.
- Kills are read from `participant.kills`, not counted from death records. A puller with no participant doc (Not in this Round, for example joined during Wrap-up and then credited by HQ entry) is missing from the result; tickets 28/32 should give such a puller a participant doc or switch `rankDeathmatch` to count `game.deaths`.
- Result message lines: top 3 positions, players with no Kill left out of the lines (default, not in the spec), so a Round with no Kills sends just `🏆 Round over.` and `Your count: 0.`. Everyone on the Roster gets it, any state.
- The refusal text for both commands is `Not offered: the Round is <panel state>.`
- `enterWrapUp` with `time limit` also re-checks `now >= endsAt` in the transaction, so a Resume that moved `endsAt` (ticket 31) wins over a stale driver read. Ticket 35 adds `last alive` and the Battle Royale result; ticket 38 the Final arena Confirm (`confirmResult` refuses anything but Wrap-up today).
- The admin Round bar still shows Time left counting down in Wrap-up (clamped at 0:00); after an early End Round now it keeps running to the old `endsAt`.
