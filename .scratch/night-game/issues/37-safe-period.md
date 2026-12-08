# Final arena triggers and the Safe period

Type: task
Status: resolved
Blocked by: 31, 36

## Goal

A Battle Royale Round's Final arena is triggered by the Zone schedule, by the living count, or by the GM's Start Final arena button. At the next tick the Safe period starts: every Zone closes, nobody has a Target, no new pull counts, and everyone is told where the arena is. A Pause during the Safe period replays it as a full Rotation on Resume.

**Do not start this ticket until the user answers the blocking question under Open questions (Engine 3).**

## Scope

Vocabulary is in [GLOSSARY.md](../../../GLOSSARY.md); the rules are in [spec.md](../spec.md).

**Conventions this ticket relies on** (from the ticket plan):

- Every state-changing action goes through `runCommand` in `src/store/`: one Firestore transaction, a pure engine function, then either a refusal (reason plus current state) or writes plus outbound messages. New rules are pure functions in `src/engine/` with vitest unit tests.
- The Rotation step ([Rotation driver](24-rotation-driver.md)) runs: (1) Waiting players join the ring; (2) the Battle Royale hook, where [Battle Royale Zones](36-battle-royale-zones.md) applies Zone events; (3) if the phase has Targets, reshuffle and send Targets. This ticket adds the Safe period branch to step 2. The driver fires while the phase is Playing or Safe period.
- Phases and the transition table are in `src/engine/phase.ts`; Resume anchors are in `src/engine/clock.ts` ([Rotation clock, phase transitions and control availability](20-round-clock-and-phase-rules.md)). Control availability comes from that table.
- The living count is the function from [Battle Royale Round](35-battle-royale-round.md): players In ring or Waiting.
- Message text lives in `src/bot/messages.ts`, verbatim from the spec. "Everyone" is every Roster player in any state, NPCs included.
- The TV board is one pure view function over the cached state ([TV board](25-tv-board.md)).

**The pending trigger** (`round.arenaRequestedAt`; spec, Battle Royale rules, Final arena trigger): whichever of three comes first.

1. **Schedule**: the last Zone's closing Rotation is reached. How it acts depends on the blocking question below. Holding the last Zone delays it; Start Final arena is the way past a held schedule.
2. **Count**: when the living count drops to or below `settings.arenaTriggerCount`, the pending trigger is set at once, in the same transaction as the death or Remove that lowered it.
3. **Button**: Start Final arena on the panel's Zones area. Confirm tap. In play only. Sets the pending trigger at once.

- While the trigger is pending, Kills carry on as normal until the next tick.
- **Undo Start Final arena**: offered In play while the trigger is pending, until the Safe period starts. No confirm tap. Clears the pending trigger, unless the count condition holds, in which case the count trigger stays set (default, see Open questions).
- Once set, the pending trigger stays until the Safe period starts or the button is undone, even if a Revive lifts the living count back above the trigger number (default, see Open questions).
- If the living count reaches one before the Safe period starts, the Round enters Wrap-up and there is no Safe period or Final arena ([Battle Royale Round](35-battle-royale-round.md) already does this; test it here).

**At the next tick with the trigger pending** (step 2 of the Rotation step):

- The phase becomes Safe period. Clear `arenaRequestedAt`.
- Close every Zone still open, with no warning or closure lines of their own.
- No reshuffle and no Targets (step 3 does nothing, since the Safe period has no Targets). Step 1 still runs, so Waiting players join the ring.
- Set the scoreboard frozen flag on the Round.
- One message to everyone, NPCs included, verbatim, arena name filled in:

```
⚠️ Ceasefire. No Kills for 5 minutes. Every Zone is closed. Get to the Basketball Court: the Final arena is next.
```

- This holds on a collapsed tick after an outage as well: if the trigger was pending, the collapsed tick starts the Safe period (default, see Open questions).

**During the Safe period** (spec, Battle Royale rules, Safe period):

- Exactly one Rotation. The clock runs; the timer counts down to the tick that starts the Final arena, caption "until the Final arena".
- Every scan is refused (check 4 in [Death by scan](27-scan-kill.md) already covers Safe period) and Show my code is refused ([Show my code](26-show-my-code.md) already covers it).
- HQ entry stays open for pulls made before the Safe period, with the puller credited. Change puller, Revive and Remove stay open (availability table).
- The scoreboard freeze means no pull from the Safe period on is a Kill. Kills entered at HQ for earlier pulls, and corrections, still change the counts (spec's reading).
- A Revive in the Safe period makes the player Waiting; they count as living at once, have no Target, and are a survivor when the Final arena starts (spec's reading, see Open questions).
- The living count reaching one during the Safe period (an HQ entry or Remove) enters Wrap-up, as in [Battle Royale Round](35-battle-royale-round.md).
- End Round now is offered (availability table).

**Pause during a Safe period** (spec, Pause and outages, Resume):

- Pause is offered in the Safe period: wire it here, reusing [Pause and Resume](31-pause-and-resume.md). The Paused phase remembers that it interrupted a Safe period. Everyone gets the Pause message as usual.
- Resume at time `R` for a Safe period started at Rotation `n`: the Safe period restarts as a full Rotation: `anchorAt = R`, `anchorRotation = n`, no reshuffle, no Rotation step. The Final arena starts at the tick after (`n + 1`, five minutes after `R`).
- Resume message (default, see Open questions): everyone gets `▶️ Back on.` only; the Safe period message is not repeated.

**TV board, Safe period row** (extend the view from [TV board](25-tv-board.md)):

- Announcement: the Safe period line without its emoji (the spec says board wording follows the bot's message set): "Ceasefire. No Kills for 5 minutes. Every Zone is closed. Get to the Basketball Court: the Final arena is next."
- Timer counts down to the Final arena, caption "until the Final arena".
- Top Kills marked "final" from the Safe period on, still showing recorded counts.
- Every Zone struck through.

## Not in scope

- The Final arena phase itself, the tick that starts it, and its message: [Final arena: arena deaths and confirming the winner](38-final-arena.md).
- Zone warnings, closures, Close early and Hold: [Battle Royale Zones: warnings, closures, Close early, Hold](36-battle-royale-zones.md).
- The living count and Wrap-up on last alive: [Battle Royale Round: setup, NPCs, living count, last one standing](35-battle-royale-round.md).
- Pause and Resume from Playing: [Pause and Resume](31-pause-and-resume.md).

## Spec sections

In [spec.md](../spec.md):

- Battle Royale rules: Final arena trigger; Safe period
- Domain model: Round (phase table rows and transitions for Safe period); Final arena (pending trigger)
- Round lifecycle and the Rotation clock: Rotation tick (step 2); Stopping play
- Pause and outages: Resume (Paused from a Safe period)
- Admin panel: Zone controls (Start Final arena); Control availability; Pause and Resume
- Message catalogue: Battle Royale broadcasts (Safe period, and the note under the table)
- TV board: By Round state (Safe period row); the freeze note under the table
- Open questions: Game engine rules 2, 3, 6, 8, 12; Telegram bot 14; Admin panel 7

## Acceptance

- [x] Unit test: the count trigger sets the pending flag at once when a death or Remove brings the living count to the trigger number; the Safe period starts at the next tick, not before.
- [x] Unit test: Start Final arena sets the flag; undo clears it; undo while the count condition holds leaves it set.
- [x] Unit test: a Revive that lifts the count above the trigger number leaves a pending trigger set.
- [x] Unit test for the schedule trigger, per the user's answer to Engine 3 (same tick, as built).
- [x] Unit test: the Safe period tick closes every open Zone with no Zone lines, sends one Safe period message to everyone including NPCs, and sends no Target.
- [x] Unit test: with the trigger pending, the living count reaching one enters Wrap-up and no Safe period starts.
- [x] Unit test: the living count reaching one during the Safe period enters Wrap-up.
- [x] Unit test: Pause in the Safe period, Resume at `R`: `anchorAt = R`, `anchorRotation = n`, no reshuffle; the next tick is `n + 1` at `R + 5 min`.
- [x] Unit test: a collapsed tick with the trigger pending starts the Safe period.
- [x] Unit test for the board view's Safe period row.
- [ ] Manual, localhost, [test-checklist.md](../test-checklist.md) line 55: when the Safe period starts, nobody has a Target and scans are refused on both phones; the board shows the Safe period row.
- [ ] Manual: press Start Final arena, undo it, press it again; the Safe period starts at the next tick.

## Open questions

- **Engine 3, schedule trigger timing: answered.** The user's answer: the Safe period starts on the same tick as the last Zone's closing Rotation, that closure folded into the Safe period message (as built). The question was: when the last Zone's closing Rotation arrives, does the Safe period start on that same tick (the last closure folded into the Safe period announcement) or on the tick after (the last closure announced normally, the Safe period one Rotation later)? The spec does not fix it.
- **Engine 12, count trigger after a Revive or an undo while the count holds** (default to build; the user may overturn it): once set, the pending trigger stays until the Safe period starts or the button is undone; undoing the button while the count condition holds leaves the count trigger set (the flag is re-set at once).
- **Engine 8 and admin 7, scoreboard freeze** (build to the spec's reading): no new pull is a Kill from the Safe period on; Kills entered for earlier pulls and corrections still change counts, and the board shows them under "final".
- **Engine 6, Revive during the Safe period** (build to the spec's reading): the player is Waiting, counts toward the living count, and is a survivor when the Final arena starts; no Target. Note for the user: the settled Revive message ends "Target arrives at the next Rotation", which is untrue here because the next Rotation starts the Final arena. Default: send it as written; the user may want a variant.
- **Engine 2, a Safe period due during an outage** (default): the collapsed tick starts the Safe period if the trigger was pending.
- **Bot 14, Resume after a Pause in the Safe period** (default): everyone gets `▶️ Back on.` only; the Safe period message is not repeated.

## Comments

- **Engine 3 answered after the build: same tick, as built** (no code change). Before the answer: Built reading: the Safe period starts on the last Zone's closing tick itself (`due >= lastZone.closesOnRotation`), that closure folded into the Safe period message. The other reading is a one-line change in `safePeriodStarts` (`src/engine/safePeriod.ts`): test `last.closed !== null` instead, so the closure goes out normally and the Safe period starts one tick later. The schedule is not a pending flag: nothing is written before the tick, so Undo never applies to it.
- New: `src/engine/safePeriod.ts` with `safePeriodStarts(round, due)`, `startSafePeriod(game, due)` (used by `rotationStep` step 2, which then skips the Zone events and step 3), `startFinalArena(game, now)`, `undoStartFinalArena(game)`. Routes `POST /api/admin/start-final-arena` and `/api/admin/undo-start-final-arena`; panel buttons in the Zones area. `/api/admin/state` now passes `arenaPending` to `availableControls`.
- Round fields: `arenaRequestedAt?: number | null`, `scoreboardFrozen?: boolean` (board `final` is `Ended || scoreboardFrozen`, so it stays through the Final arena and Wrap-up). Message: `safePeriod(arenaName)`.
- Count trigger lives in `stopAtLastAlive(game, outcome, now)` (now takes `now`; `removePlayer(game, playerId, now)` too). Set only when the write actually lowers the living count to or below the trigger number, In play or Paused from play, and not already pending. It is also set on the death that reaches last alive, so a Revive that reopens that Wrap-up starts the Safe period at the reopen tick (the trigger is still pending).
- Undo while the count condition holds is a refusal ("the Final arena stays on"), writing nothing. Start Final arena pressed again while pending is refused.
- Resume from a Safe period: state Safe period, `anchorAt = R`, `anchorRotation = n`, everyone `▶️ Back on.` only, no Rotation step.
- Revive in the Safe period: unchanged from ticket 29/35 (Waiting, living, no Target, joins the ring at the next step); the Revive message still says "Target arrives at the next Rotation" (engine 6 note).
- Ticket 38: the tick from Safe period still runs `rotationStep` as before (Waiting join, no Targets, `zoneStep` a no-op); the Final arena start is yours. The `Start Final arena` button stays shown next to Undo while pending (pressing it is refused). Later review fix: Start Final arena is hidden while a trigger is pending, and Undo is hidden while the count condition holds.
- Not verified: the two manual lines (localhost), and the new routes and panel buttons (no app test).
