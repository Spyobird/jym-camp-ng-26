# Battle Royale Round: setup, NPCs, living count, last one standing

Type: task
Status: resolved
Blocked by: 29, 30, 32

## Goal

A GM can set up and start a Battle Royale Round. Dead players become NPCs who never get a Target again, the living count is kept, and when it reaches one outside the Final arena the Round enters Wrap-up; Confirm result names the last one standing, or no winner if the Round was ended early. A Revive that brings the count back to two reopens play.

## Scope

Vocabulary is in [GLOSSARY.md](../../../GLOSSARY.md); the rules are in [spec.md](../spec.md).

**Conventions this ticket relies on** (from the ticket plan):

- Every state-changing action goes through `runCommand` in `src/store/` ([Set up and start a Deathmatch Round](23-start-deathmatch-round.md)): one Firestore transaction that reads the Round and what the command needs, calls a pure function in `src/engine/`, and gets back either a refusal (reason plus current state) or writes plus outbound messages. New rules here are pure functions in `src/engine/` with vitest unit tests.
- Message text lives in `src/bot/messages.ts`, carried verbatim from the spec with stand-ins filled from live data. Messages go through the send queue.
- A participant is **In ring** exactly when their id is in `round.ring`; participant `state` is `alive`, `dead`, `waiting` or `removed`. A Roster player with no participant doc is **Not in this Round**.
- Control availability comes from the one table in `src/engine/phase.ts` ([Rotation clock, phase transitions and control availability](20-round-clock-and-phase-rules.md)); the panel shows only available controls and `runCommand` re-checks.
- The TV board is computed from the cached state by one pure function ([TV board](25-tv-board.md)); add rows there, do not store a `board` field.
- "Everyone" is every Roster player in any state, NPCs included.

**Setup** (spec, Admin panel, Round setup; Domain model, Round):

- Battle Royale fields on the setup form: an ordered Zone list (each a typed name plus the Rotation number it closes on), the living count that triggers the Final arena, and the Final arena's name (a typed place name). No time limit. Rotation length is not a field.
- Prefilled from `config/current.lastSettings` for Battle Royale. Stored in `round.settings` as `zones` (ordered `{name, closesOnRotation}`), `arenaTriggerCount`, `arenaName`. The per-Zone runtime state (`round.zones`) belongs to [Battle Royale Zones](36-battle-royale-zones.md).
- Validation (default, see Open questions): Zone names non-empty; closing Rotations whole numbers of at least 1 and non-decreasing in list order (two Zones may share a Rotation); trigger count at least 2. Refuse Start with the reason shown when a field fails.

**Start** (same rules as [Set up and start a Deathmatch Round](23-start-deathmatch-round.md)): one button, confirm step showing the mode and Roster count; refused while a Round is running (Wrap-up included) and when the Roster has fewer than two players. Every Roster player In ring, alive, zero Kills, a fresh random ring, Rotation zero at once. Enable the Battle Royale option that ticket left refused or hidden. Message to everyone, each with their own Target, verbatim:

```
🎯 Battle Royale is live. One life, last one standing wins. New Target every 5 minutes. Zones will close, so watch for my warnings.
Your Target: Ben K
```

**NPCs** (spec, Battle Royale rules, Death and NPCs):

- A death in Battle Royale uses the NPC death message, which [Death by scan](27-scan-kill.md) already selects by mode: `💀 You're down.` / `Report to HQ. You're an NPC for the rest of this Round: sash stays on, and you can't kill or be killed.`
- No Returned in Battle Royale (the availability table already hides it; check `runCommand` refuses it).
- An NPC never gets a Target again and is never put back in the ring, except by Revive. After the death message they get only broadcasts.
- The panel shows a dead Battle Royale player as an NPC.

**Living count**: the number of players In ring or Waiting (participant `state` `alive` or `waiting`). Deaths and Removes lower it; Revive raises it at once. Expose it as one pure function; [Final arena triggers and the Safe period](37-safe-period.md) uses it for the count trigger.

**Last one standing**: after every write that lowers the living count (a death by scan, HQ entry, or a Remove), if the Round is Battle Royale, the phase is Playing, Paused or Safe period, and the living count is now one, the Round enters Wrap-up in the same transaction, with `wrapUpReason` = last alive, and everyone gets the Wrap-up message from [Wrap-up (time limit, End Round now) and Confirm result for Deathmatch](30-wrap-up-and-confirm.md): `⏹ Time. Stand down. If your sash was pulled and never scanned, report to HQ now. Results soon.` This applies even when a Final arena trigger is pending: then there is no Safe period and no Final arena. In the Final arena the count reaching one does not end play.

**Revive that reopens play** (spec, Round lifecycle, Wrap-up):

- In a Battle Royale Wrap-up whose `wrapUpReason` is last alive, a Revive that brings the living count to two or more returns the Round to Playing.
- A fresh Rotation fires at once, numbered and anchored as on Resume: `anchorAt = now`, `anchorRotation = currentRotation + 1`, then the Rotation step for that number (Waiting players, the revived one included, join the ring; reshuffle; Targets). Use the Resume anchor function in `clock.ts`.
- Messages (default, see Open questions): the revived player gets the Revive message from [Change puller, Revive, Returned and its undo](29-change-puller-revive-returned.md), then everyone gets the Resume message: players in the ring `▶️ Back on.` / `🎯 New Target` / `Dee M`; everyone else `▶️ Back on.` only.
- A Wrap-up entered by End Round now is never reopened by a Revive.

**Result** at Confirm result (extends [Wrap-up (time limit, End Round now) and Confirm result for Deathmatch](30-wrap-up-and-confirm.md)):

- `wrapUpReason` last alive: `result.winnerId` = the one living player; everyone gets `🏆 Round over. Last one standing: Cal W.`
- `wrapUpReason` end Round now: no winner; everyone gets `⏹ Round over. Called early, no winner.`
- After that the Round is Ended and locked, as for Deathmatch.

**TV board** (extend the board view function from [TV board](25-tv-board.md)):

- Side column, Battle Royale only: the count alive, as "23 of 40 alive".
- Result confirmed: the announcement shows the winner, or no winner.
- Never shown: any NPC or dead status against a name.

## Not in scope

- Zone state, warnings, closures and their controls: [Battle Royale Zones: warnings, closures, Close early, Hold](36-battle-royale-zones.md).
- The Final arena triggers (including the count trigger) and the Safe period: [Final arena triggers and the Safe period](37-safe-period.md).
- The Final arena phase and Confirm result inside it: [Final arena: arena deaths and confirming the winner](38-final-arena.md).
- Late-joiner handling in Battle Royale (Not in this Round, and its message): [Late joiners and Remove during a Round](32-late-joiners-and-remove.md). The Remove itself is there too; this ticket adds only the living-count check.
- The death message selection by mode: [Death by scan: checks, Kill, ring repair, refusals on both phones](27-scan-kill.md).

## Spec sections

In [spec.md](../spec.md):

- Battle Royale rules: Death and NPCs
- Domain model: Round (settings, phase transitions); Player state within a Round (NPC); Result
- Round lifecycle and the Rotation clock: Setup and Start; Stopping play; Wrap-up (Revive that reopens play); Confirm result; Between Rounds
- Ring rules: Remove (Battle Royale bullet); Revive
- Admin panel: Round setup (Battle Royale fields); Revive (last bullet); Roster management (Remove, Battle Royale)
- Message catalogue: Round start, Battle Royale; Death, Battle Royale (NPC); Result, Battle Royale (both); Delivery rules (NPC bullet)
- TV board: Layout regions (count alive); By Round state (Result confirmed, Battle Royale)

## Acceptance

- [x] Unit tests for setup validation: each default rule refuses and accepts as stated.
- [x] Unit tests for the living count: deaths and Removes lower it; Revive raises it; Not in this Round players are not counted.
- [x] Unit test: a death that leaves one living player in Playing, Paused or Safe period enters Wrap-up with reason last alive; the same in the Final arena does not.
- [x] Unit test: a Remove of the second-last living player enters Wrap-up.
- [x] Unit test: a Revive in a last-alive Wrap-up reopens play at Rotation `currentRotation + 1` with the revived player In ring; a Revive in an End-Round-now Wrap-up does not.
- [x] Unit test: an NPC is never put in the ring at a tick and never sent a Target.
- [x] Unit tests for the result: winner named on last alive; no winner on End Round now.
- [ ] Integration test (Firestore emulator): a Deathmatch Round confirmed, then a Battle Royale Round started; the Roster carries over and every Kill count starts at zero.
- [ ] Manual, localhost, [test-checklist.md](../test-checklist.md) line 49: start a Battle Royale with two Zones and one arena; the Roster carries over, Kills do not.
- [ ] Line 51, Targets half: each player gets one Target in the Round start message.
- [ ] Line 53: A scans their Target; the Target is dead for good and the panel shows no Returned button on them.
- [ ] Line 54: a new account joining mid-Round is told it is in from the next Round (message built in [Late joiners and Remove during a Round](32-late-joiners-and-remove.md); passes once this ticket exists).
- [ ] Line 57, winner half (with [Final arena](38-final-arena.md)): Confirm result names the last player alive as winner.
- [ ] Manual: the board shows "N of M alive" in Battle Royale and nothing about who is dead.

## Open questions

- **Engine 4, Zone setup validation** (default to build; the user may overturn it): Zone names non-empty; closing Rotations whole numbers of at least 1 and non-decreasing in list order (two Zones may share a Rotation); trigger count at least 2.
- **Engine 7, which Revive reopens a Battle Royale Wrap-up** (default): any Revive that brings the living count back to two or more.
- **Bot 14, message when a Revive reopens play** (default): the Resume message, `▶️ Back on.` plus the Target block for players in the ring, `▶️ Back on.` only for everyone else.
- **"M" in "23 of 40 alive"** (default, not in the spec): the number of players who were In ring at Start.
- **No living player at Confirm result** (not in the plan; default, not in the spec): in a last-alive Wrap-up, HQ entry and Remove stay open, so the last living player can still be recorded dead (for example two players who pulled each other at once). Default: Confirm result is refused while no player is living, with the reason shown, so a GM fixes it with Revive first. This is one of the options in the blocking question on [Final arena](38-final-arena.md) (Engine 5); the user's answer there should settle this case too.

## Comments

Built without the Firestore emulator and without Telegram. New files: `src/engine/battleRoyale.ts` (`battleRoyaleRefusal(settings)`, `startBattleRoyale(game, settings, now, rng)`, `reviveAndReopen(game, playerId, now, rng)`), `src/engine/living.ts` (`isLiving(p)`, `livingCount(participants)`, `afterWrites(game, writes)`, `stopAtLastAlive(game, outcome)`), tests in `src/engine/battleRoyale.test.ts`.

Not verified:
- **Firestore code never run.** The emulator test (Deathmatch confirmed, then Battle Royale started: Roster carries over, Kills zero, both modes' `lastSettings` kept by the merge) is in `src/store/rounds.test.ts` and skips without `FIRESTORE_EMULATOR_HOST`; unticked.
- Manual lines 49, 51, 53, 54, 57 and the board line not run (need Telegram). The panel and board build; neither was looked at in a browser.

Decisions for later tickets:
- **Start** is shared: `startRound(game, mode, settings, invalid, startText, now, rng)` in `round.ts`; `startDeathmatch` adds `endsAt`. `Round.endsAt` is now optional (Deathmatch only); `isDeathmatchOver` takes `undefined` as never over. `Round.settings` is `{ timeLimitMinutes } | BattleRoyaleSettings` (`{ zones: {name, closesOnRotation}[], arenaTriggerCount, arenaName }`, names trimmed, nothing else from the request stored). `config.lastSettings['Battle Royale']` prefills the form.
- `POST /api/admin/start-round` takes `{ mode: 'Battle Royale', zones, arenaTriggerCount, arenaName }`; no `mode` (or any other) is Deathmatch `{ timeLimitMinutes }`. Validation (engine 4 default) also requires a typed arena name; an empty Zone list is allowed. Refusal texts: `Zone N needs a name.`, `<Zone> must close on a whole Rotation number of at least 1.`, `<Zone> closes before the Zone above it: list Zones in closing order.`, `The living count that triggers the Final arena must be a whole number of at least 2.`, `Type the Final arena's name.`
- **Last alive**: `stopAtLastAlive` wraps the outcome of `scan`, `enterDeath` and both `removePlayer` returns (a Waiting player is living too). Living count `<= 1` in a phase `nextPhase(..., 'last alive')` allows enters Wrap-up, clears `pausedAt` if Paused, and appends the Wrap-up message to everyone still on the Roster (a removed player is not sent it). Ticket 38's arena death needs no call: `nextPhase` refuses it in the Final arena. Ticket 37's count trigger can use `livingCount(afterWrites(game, outcome.participants))`.
- **Revive**: the route now calls `reviveAndReopen`; it is `revive` plus the reopen. The reopen reuses the new `freshRotation(game, writes, now, rng)` in `pause.ts` (Resume uses it too): `anchorAt = now`, `anchorRotation = n + 1`, the Rotation step, `▶️ Back on.` above each Target, alone for everyone else. The revived player reads the Revive message first. `wrapUpReason` stays stored after a reopen (harmless, like `pausedFrom`).
- Resume no longer shifts `endsAt` when the Round has none (the ticket 31 `shortcut:` is gone).
- **Result**: `round.result` is `ResultLine[]` (Deathmatch) or `{ winnerId: string | null }` (Battle Royale). `/api/admin/state` `lastResult` is the ranking or `{ winner: name | null }`. Confirm result in a last-alive Wrap-up with nobody living is refused: `Nobody is living: Revive the last one standing before you confirm.` (default from Open questions). `confirmResult` still refuses outside Wrap-up (Final arena is ticket 38).
- Returned in Battle Royale is refused with `Battle Royale has no Returned: an NPC stays dead unless revived.` (before the availability check).
- **Board**: `BoardView.countAlive` = `"N of M alive"` in Battle Royale until Ended, M = participant docs (in Battle Royale only Start creates them, removed ones included); shown in the side column above Top Kills. Ended Battle Royale announcement: `Round over. Last one standing: <name>.` or `Round over. Called early, no winner.`
- Panel: mode select offers Battle Royale with Zone rows (add/remove, in list order), the trigger count and the arena name; a dead player shows as `NPC` in Battle Royale (the API still sends `dead`).

