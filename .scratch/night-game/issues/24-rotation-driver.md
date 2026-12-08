# Rotation driver: ticks every five minutes with new Targets

Type: task
Status: resolved
Blocked by: 23

## Goal

The Round ticks every five minutes on the stored grid: Waiting players join the ring, the ring is reshuffled and every player in the ring gets a new Target, and this holds across a restart or redeploy.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). Grid arithmetic comes from `clock.ts` and phase facts from `phase.ts` ([Rotation clock, phase transitions and control availability (pure)](20-round-clock-and-phase-rules.md)); the ring comes from `ring.ts` ([Ring engine: reshuffle, repair, assignment history (pure)](19-ring-engine.md)). The step itself is a pure function in `src/engine/`, applied through `runCommand` (one Firestore transaction: re-check the guard, then commit writes and hand messages to the send queue).

**The driver**
- Runs in-process every second and once at boot (spec, Architecture pseudocode).
- When the stored Round state is In play (and Safe period, once [Final arena triggers and the Safe period](37-safe-period.md) exists) and `dueIndex(now) > currentRotation`, run one Rotation step numbered `due = dueIndex(now)`.
- Missed Rotations collapse: if `due > currentRotation + 1` (after an outage or a slow boot), it is still one step numbered `due`: one reshuffle, one Target message per player.
- No tick in Paused, Final arena, Wrap-up or Ended.
- The clock never shifts because of Kills: nothing outside a Resume (or a Revive that reopens play) moves the anchors.
- Leave room for the Deathmatch end check, which [Wrap-up (time limit, End Round now) and Confirm result for Deathmatch](30-wrap-up-and-confirm.md) adds: it must run before the Rotation check in each driver pass, because no tick fires at or after `endsAt` and a 45-minute limit puts Rotation 9 exactly at `endsAt`. (The spec's pseudocode checks the Rotation first; follow the spec's rule, not that order.)

**The Rotation step**, in this order:
1. Waiting players join the ring (participants with state `waiting` become `alive` and In ring; this covers late joiners, Returned players and revived players).
2. A hook for Battle Royale events due at this Rotation number (Zone closures and warnings, Safe period start). A no-op here; filled by [Battle Royale Zones: warnings, closures, Close early, Hold](36-battle-royale-zones.md) and [Final arena triggers and the Safe period](37-safe-period.md). Its output may add lines to the top of each player's message.
3. If the phase has Targets: reshuffle the whole ring (`reshuffle`, with each player's previous Target from the ring before the step as the no-keep constraint; joiners have none), and send every player in the ring their new Target:
   `🎯 New Target`
   `Dee M`
   One message per player: any Zone lines first, then the Target block. The Target name is last, alone on its line, and is the player's current Roster name.
- Set `currentRotation = due` and update each player's `recentHitmen` through the ring engine helper (entries for this Rotation and the two before).
- The Target block's lead can be prefixed: [Pause and Resume](31-pause-and-resume.md) runs this same step at Resume and sends `▶️ Back on.` above the Target block instead of a plain Rotation message.
- Thin rings need no special rule: a ring of two makes the pair hunt each other; a ring of one gives its member no Target, so nobody in it is sent a Target message; an empty ring sends nothing. The Round runs on.

**Guard**
- The step commits only if the stored `currentRotation` is still below `due`, checked inside the transaction. During a Cloud Run redeploy two revisions briefly overlap; the guard stops both firing the same Rotation. A losing attempt writes nothing and sends nothing.

**Restart**
- At boot the driver reloads the Round from Firestore and resumes on the stored grid; nothing about the clock lives only in memory.

## Not in scope

- Deathmatch time limit into Wrap-up, and Wrap-up instead of a collapsed tick when `endsAt` passed while down: [Wrap-up (time limit, End Round now) and Confirm result for Deathmatch](30-wrap-up-and-confirm.md).
- Pause and Resume: [Pause and Resume](31-pause-and-resume.md).
- Zone events in the hook: [Battle Royale Zones: warnings, closures, Close early, Hold](36-battle-royale-zones.md).
- Safe period and Final arena transitions: [Final arena triggers and the Safe period](37-safe-period.md), [Final arena: arena deaths and confirming the winner](38-final-arena.md).
- Re-sending Targets that were not delivered: [Target re-send after a restart or failed send](39-target-resend-after-restart.md).
- Returned and Revive themselves (this ticket only moves `waiting` players into the ring): [Change puller, Revive, Returned and its undo](29-change-puller-revive-returned.md).

## Spec sections

In [spec.md](../spec.md):
- Round lifecycle and the Rotation clock: Rotation tick; The clock; Missed Rotations (Deathmatch part)
- Domain model: Rotation
- Ring rules: Reshuffle at a Rotation; Thin ring in Deathmatch
- Message catalogue: Round start and Targets (Target on a Rotation); Delivery rules (Rotation message; missed Rotations)
- Architecture: Rotation clock and timed work
- Pause and outages: Restart

## Acceptance

- [x] Unit tests of the step on fixture states:
  - a Waiting player joins the ring and gets a Target;
  - nobody keeps their previous Target in a ring of four or more;
  - a ring of two: the pair each get the other as Target;
  - a ring of one: no Target message is sent;
  - `currentRotation` becomes `due` and `recentHitmen` gains an entry for `due` and drops entries older than `due - 2`;
  - a collapsed step (three Rotations missed) produces one message per player numbered `dueIndex(now)`.
- [x] Unit test: the driver does not run the step in Paused, Wrap-up or Ended.
- [x] Unit test: a renamed player's new name appears in the next Rotation message.
- [ ] Integration test (emulator): two drivers running the same due step at once commit it once and send one message per player.
- [x] Integration test: stop the process mid-Round, restart after a Rotation boundary, and the next tick fires on the original grid.
- [ ] Manual, localhost, [test-checklist.md](../test-checklist.md) line 28: wait 5 minutes after Start → everyone gets a new Target.

## Open questions

None for this ticket. How a collapsed tick applies skipped Battle Royale events (spec Open questions, engine 2) is handled in the Zones and Safe period tickets.

## Comments

Pure step `rotationStep(game, due, rng)` in `src/engine/round.ts`; driver `driverPass` / `startDriver` in `src/driver.ts`, started in `src/main.ts`; cheap poll `currentRound(db)` in `src/store/rounds.ts`; message `newTarget(target)` in `src/bot/messages.ts`. Tests: `src/engine/round.test.ts` (step), `src/driver.test.ts` (driver).

Not verified:
- **Firestore code never run** (no emulator here): `currentRound(db)` and the step going through the real `runCommand` transaction. The emulator test "two drivers at once commit once" is written in `src/driver.test.ts` and skips without `FIRESTORE_EMULATOR_HOST`, so that box stays unticked. The same race passes against the in-memory store (the losing pass is refused by the guard).
- The restart test runs against the in-memory store. The driver keeps no state between passes, and every pass reads the stored Round, so a new process uses the same grid.
- Manual line 28 has not been run.

Decisions for later tickets:
- `rotationStep(game, due, rng)` guard: the Round is In play or Safe period and the stored `currentRotation < due`. Otherwise it returns a refusal (`Rotation N is not due.`) and writes nothing. Waiting players become `alive` and join the ring in any phase. Only `In play` reshuffles and sends Targets; in Safe period the ring keeps its order and nobody is sent a Target (ticket 37 fills that in). It writes `{ currentRotation: due, ring }` and, per Target, `recentHitmen` (via `newAssignments([], ring, due)`). In a ring of one, nobody's `recentHitmen` is pruned.
- Step 2 (Battle Royale events) is only a comment in `rotationStep`. Tickets 36 and 37 add the Zone lines, and ticket 31 adds the `▶️ Back on.` lead above `newTarget(...)`. The guard is in the same function, so Resume (ticket 31) has to split it out or set `currentRotation` below the Rotation it fires.
- The driver pass reads only `config/current` and the Round (2 reads a second, about 7,200 an hour while a Round exists). It runs the transaction only when `dueTick(round, now)` is not null and `tickMayFire(round, due)` holds, so no tick fires at or after `endsAt`. If `endsAt` passed during an outage, nothing fires until ticket 30's end check, which goes where the comment in `driverPass` marks, before the Rotation check.
- `startDriver` skips a pass while the previous one is still running.
