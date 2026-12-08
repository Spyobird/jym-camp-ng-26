# Rotation clock, phase transitions and control availability (pure)

Type: task
Status: resolved

## Goal

A pure, unit-tested module for the Rotation grid, the Round phase transitions and the control availability table, so the Rotation driver, Pause and Resume, and the admin panel all read one source.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). Everything lives in `src/engine/` and is pure: the current time is passed in.

Field names (fixed for all tickets): the spec's `anchorTime` / `anchorIndex` are stored as `anchorAt` / `anchorRotation`; `lastFiredIndex` is `currentRotation`; `endTime` is `endsAt`.

**`src/engine/clock.ts`**
- Rotation length is a constant, 5 minutes, in both modes. It is not a setting.
- `dueIndex(now) = anchorRotation + floor((now - anchorAt) / 5 min)`.
- `tickTime(k) = anchorAt + (k - anchorRotation) * 5 min`.
- Countdown end: `tickTime(currentRotation + 1)`. This is what the Round bar and the board count down to.
- A tick is due when `dueIndex(now) > currentRotation`, and only in Playing or Safe period.
- Missed Rotations: when `dueIndex(now) > currentRotation + 1`, there is one tick, numbered `dueIndex(now)` (one reshuffle, not one per missed Rotation).
- Deathmatch `endsAt` = Start + time limit + the length of every Pause.
- `isDeathmatchOver(now)`: `now >= endsAt`. No tick fires at or after `endsAt`: expose a check so the driver can tell that a due tick whose `tickTime` is at or after `endsAt` must not fire.
- Resume anchors, in one function so the reading can change (see Open questions). For Resume at time `R` of a Pause that began at `S` during Rotation `n`:
  - paused from Playing: `anchorAt = R`, `anchorRotation = n + 1`; the tick for `n + 1` fires at once;
  - paused from a Safe period: `anchorAt = R`, `anchorRotation = n`; the Safe period replays as a full Rotation; no reshuffle;
  - Deathmatch `endsAt += R - S`.
- A Revive that reopens a Battle Royale Wrap-up anchors as on Resume from Playing; use the same function.

**`src/engine/phase.ts`**
- Phases: Playing, Paused, Safe period, Final arena, Wrap-up, Ended. Paused remembers whether it interrupted Playing or a Safe period.
- The phase table, per phase: does the clock run, are Targets held, do new pulls count as Kills, are scans accepted (spec, Domain model, Round):

  | Phase | Clock | Targets | Pulls count | Scans |
  | --- | --- | --- | --- | --- |
  | Playing | runs | yes | yes | accepted if valid |
  | Paused | halted | none | no | refused |
  | Safe period | runs, one Rotation | none | no | refused |
  | Final arena | stopped | none | no | refused |
  | Wrap-up | stopped | none | no | refused |
  | Ended | stopped | none | no | refused |

- "Running" means from Start until Confirm result, Wrap-up included.
- `nextPhase(phase, event, context)` returning the new phase or a refusal, covering every row of the spec's transition table:
  - no Round, or last Round Ended + Start → Playing (Rotation zero fires at once);
  - Playing + Pause → Paused; Safe period + Pause → Paused (remembers Safe period);
  - Paused + Resume → Playing, or Safe period if paused from one;
  - Playing (Battle Royale) + first tick after a Final arena trigger → Safe period;
  - Safe period + next tick → Final arena;
  - Playing (Deathmatch) + time limit reached → Wrap-up;
  - Playing, Paused or Safe period (Battle Royale) + living count reaches one → Wrap-up;
  - any running phase except Wrap-up + End Round now → Wrap-up;
  - Wrap-up (Battle Royale, entered because the living count reached one) + a Revive brings the living count to two or more → Playing, with a fresh Rotation at once;
  - Wrap-up or Final arena + Confirm result → Ended.
  Any other pair is a refusal.
- Map phases to the panel's state names: No Round (no Round, or the last one Ended), In play (Playing), Paused, Safe period, Final arena, Wrap-up. The stored `round.state` values are the panel names plus Ended.

**`availableControls(roundState, mode, extra)`**
The whole Control availability table, as written in the spec, returning which controls are offered and which need a confirm tap:

| Control | No Round | In play | Paused | Safe period | Final arena | Wrap-up | Confirm tap |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Start Round | Yes | | | | | | Yes (shows mode and Roster count) |
| Pause | | Yes | | Yes | | | No |
| Resume | | | Yes | | | | No |
| End Round now | | Yes | Yes | Yes | Yes | | Yes |
| Close Zone early (BR) | | Yes | | | | | No |
| Hold Zone (BR) | | Yes | | | | | No |
| Start Final arena (BR) | | Yes | | | | | Yes |
| Undo Start Final arena (BR) | | Yes, until the Safe period starts | | | | | No |
| HQ entry | | Yes | Yes | Yes | | Yes | No |
| Arena death (BR) | | | | | Yes | | No |
| Change puller | | Yes | Yes | Yes | Yes | Yes | No |
| Revive | | Yes | Yes | Yes | Yes | Yes | No |
| Returned (DM) | | Yes | Yes | | | | No |
| Undo Returned (DM) | | Yes, until the next Rotation | Yes | | | | No |
| Confirm result | | | | | Yes | Yes | Yes |
| Rename, Ask again | Yes | Yes | Yes | Yes | Yes | Yes | No |
| Remove | Yes | Yes | Yes | Yes | Yes | Yes | Yes |

- BR-only controls are never offered in Deathmatch; DM-only controls never in Battle Royale.
- `extra` carries the facts the two conditional cells need: whether a Final arena trigger is pending (Undo Start Final arena), and whether the Returned player's next Rotation has fired (Undo Returned).
- This table is the single source: the panel shows only what it returns, and `runCommand` re-checks it on the server.
- Per-player conditions on row controls (Enter death only on alive players, Revive only on dead ones, and so on) belong to the tickets that build those controls.

## Not in scope

- Running the clock and applying a tick: [Rotation driver: ticks every five minutes with new Targets](24-rotation-driver.md).
- Entering Wrap-up at `endsAt`: [Wrap-up (time limit, End Round now) and Confirm result for Deathmatch](30-wrap-up-and-confirm.md).
- Applying Pause and Resume: [Pause and Resume](31-pause-and-resume.md).
- The Final arena trigger and the Safe period: [Final arena triggers and the Safe period](37-safe-period.md).
- Any persistence or messages.

## Spec sections

In [spec.md](../spec.md):
- Domain model: Round; Pause; Wrap-up
- Round lifecycle and the Rotation clock: The clock; Missed Rotations; Stopping play
- Pause and outages: Resume (the arithmetic only)
- Admin panel: Round states; Control availability
- Architecture: Rotation clock and timed work

## Acceptance

vitest unit tests:

- [x] `dueIndex` and `tickTime` at, just before and just after tick boundaries, with a non-zero `anchorRotation`.
- [x] The countdown end is `tickTime(currentRotation + 1)`.
- [x] A collapse: with three Rotations missed, one tick numbered `dueIndex(now)` is reported due.
- [x] No tick is due in Paused, Final arena, Wrap-up or Ended.
- [x] `isDeathmatchOver` at `endsAt - 1 ms`, `endsAt`, and after; a tick whose time equals `endsAt` (45-minute limit, Rotation 9) is reported as not to fire.
- [x] Resume from Playing: `anchorAt = R`, `anchorRotation = n + 1`, `endsAt` moved by `R - S`.
- [x] Resume from a Safe period: `anchorAt = R`, `anchorRotation = n`.
- [x] Every row of the transition table, and a sample of refused pairs (Pause in Wrap-up, Resume in Playing, Confirm result in Playing, End Round now in Wrap-up, Start while running).
- [x] Every cell of the control availability table, for both modes, including both conditional cells and every confirm-tap flag.

No [test-checklist.md](../test-checklist.md) lines belong to this ticket directly.

## Open questions

- **Resume numbering** (spec Open questions, engine 1): build to the spec's reading: Resume fires `n + 1` at once; a paused Safe period replays `n`. Keep it in the one Resume-anchors function so it can change. A default the user may overturn.
- **Cells the decisions are silent on** (engine 11, admin 10): End Round now while Paused and in the Final arena, Zone controls while Paused, Returned in Wrap-up, HQ entry in the Final arena. Build to the availability table as written. A default the user may overturn.

## Comments

Built in `src/engine/clock.ts`, `src/engine/phase.ts` and `src/engine/controls.ts` (availableControls), with colocated tests; all acceptance lines verified by vitest. Times are epoch milliseconds.

- The Playing phase is stored and named `'In play'` (the stored `round.state` value), so no separate phase-to-state mapping is needed; `panelState` maps no Round and Ended to No Round.
- `nextPhase` treats a tick in Playing with no pending Final arena trigger (or in Deathmatch) as staying in Playing rather than a refusal; a tick in any other phase but Safe period is refused.
- Paused carries `pausedFrom` and Wrap-up carries `wrapUpReason`; `pausedFrom` is a Round field the spec's data model does not list yet. Ended does not carry `wrapUpReason`; callers keep the stored field.
- Unverified: how the driver fires Rotation zero at Start (with `currentRotation` before the first tick) is left to the Start and driver tickets.
