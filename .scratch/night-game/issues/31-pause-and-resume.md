# Pause and Resume

Type: task
Status: resolved
Blocked by: 24

## Goal

A GM pauses play (no Targets, no scans, clock halted, everyone told) and resumes it with a fresh Rotation on a re-anchored grid.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). Both controls go through `runCommand` (one Firestore transaction that re-checks the state, then a refusal shown to the GM, or writes plus messages handed to the send queue). Availability comes from `availableControls` and anchors from the Resume-anchors function in [Rotation clock, phase transitions and control availability (pure)](20-round-clock-and-phase-rules.md). Message text lives in `src/bot/messages.ts`, verbatim.

**Pause**
- Offered In play (and in a Safe period, which [Final arena triggers and the Safe period](37-safe-period.md) wires). Not offered in the Final arena or Wrap-up. No confirm tap.
- Always a GM's press; the system never pauses itself.
- On press: state Paused; store `pausedAt` (`S`) and the interrupted phase. The clock halts (the driver fires no tick while Paused), nobody holds a Target, every scan is refused and no code can be shown.
- Target messages still waiting in the send queue when the Pause commits are not sent (Delivery rules: nobody is sent a Target during a Pause; the plan does not spell this out).
- Everyone (every Roster player, in any state, dead included) gets:
  `⏸ PAUSED. Hold where you are. Nobody is fair game. If your sash was pulled before now, report to HQ.`
- While Paused, HQ entry, Change puller, Revive, Returned and Remove stay open (from the availability table), and players can still join. Nothing to build for these here.
- The Round bar shows Paused and "clock stopped"; the Deathmatch time left stops counting down.

**Resume** (from a Pause that interrupted Playing)
- Offered only while Paused. No confirm tap.
- At Resume time `R`, for a Pause that began at `S` during Rotation `n`:
  - Deathmatch `endsAt += R - S`;
  - `anchorAt = R`, `anchorRotation = n + 1`;
  - clear `pausedAt`; state In play;
  - run the Rotation step for `n + 1` at once, in the same `runCommand` ([Rotation driver: ticks every five minutes with new Targets](24-rotation-driver.md)): Waiting players join the ring, Battle Royale events for `n + 1` apply through the step's hook, the ring is reshuffled.
- Messages, one per player:
  - players in the ring after the step:
    `▶️ Back on.`
    `🎯 New Target`
    `Dee M`
  - every other Roster player (dead, waiting for the next Round, NPCs): `▶️ Back on.` only.
- Next to the Resume button the panel advises entering any paper-log deaths first, for example "Enter the paper log at HQ before you resume." (wording is a default, not in the spec). It does not block Resume.
- A death entered after Resume removes the player from the ring at the moment of entry; a Hitman sent that player meanwhile is not compensated. Nothing to build.
- A second Pause or Resume press from another GM is refused as stale, with the current state shown (`runCommand`).

**Service outage**: only the recorded Pause shifts the time limit; a whistle on the ground while the service is down shifts nothing.

## Not in scope

- Pause during a Safe period and its Resume (Safe period replayed as a full Rotation): [Final arena triggers and the Safe period](37-safe-period.md).
- The TV board's PAUSED view: [TV board: timer, top Kills, Deathmatch states, connection loss](25-tv-board.md).
- The scan and Show my code refusals while Paused (they read the Round state): [Death by scan: checks, Kill, ring repair, refusals on both phones](27-scan-kill.md) and [Show my code: mint a one-use QR code](26-show-my-code.md).
- Late joiners during a Pause (Waiting, in at the Resume tick): [Late joiners and Remove during a Round](32-late-joiners-and-remove.md).
- End Round now while Paused: [Wrap-up (time limit, End Round now) and Confirm result for Deathmatch](30-wrap-up-and-confirm.md).

## Spec sections

In [spec.md](../spec.md):
- Pause and outages: Two kinds of failure; Pause; Resume; Pulls during a service outage
- Domain model: Pause
- Admin panel: Pause and Resume
- Message catalogue: Stops and endings (Pause; Resume); Delivery rules
- Operations on the night: Service outage procedure (steps 1, 6, 8)

## Acceptance

- [x] Unit test: Pause stores `pausedAt` and the interrupted phase and sends the Pause message to every Roster player, dead ones included.
- [x] Unit test: Resume numbering and anchors: paused during Rotation `n`, Resume gives `anchorAt = R`, `anchorRotation = n + 1`, `currentRotation = n + 1`, and the next tick at `R + 5 min`.
- [x] Unit test: Deathmatch `endsAt` moves later by exactly `R - S`.
- [x] Unit test: on Resume a Waiting player joins the ring and gets `▶️ Back on.` with a Target; a dead player gets `▶️ Back on.` only.
- [x] Unit test: the driver fires no tick while Paused, even across several Rotation boundaries.
- [ ] Integration test (emulator): a second Pause press is refused as stale with the current state; likewise a second Resume.
- [ ] Manual, localhost, [test-checklist.md](../test-checklist.md) line 41: GM presses Pause → Pause message, no Targets, clock stopped on the Round bar; Resume → play continues with a fresh Target. The "scans refused" part of the line passes once the scan ticket is built.

## Open questions

- **Resume numbering** (spec Open questions, engine 1): build to the spec's reading: Resume fires `n + 1` at once. A default the user may overturn.
- **Resume variants** (bot 14): build to the proposal: players not in the ring get the first line only. A default the user may overturn.
- **Pause during a service outage** (admin 14): build to the spec's reading: only the recorded Pause shifts the time limit. A default the user may overturn.

## Comments

Built without the Firestore emulator and without Telegram. Pure commands in `src/engine/pause.ts`: `pause(game, now)` and `resume(game, now, rng)`; messages `paused()` and `backOn()` in `src/bot/messages.ts`. Routes `POST /api/admin/pause` and `POST /api/admin/resume` (409 `{ error }` on refusal, text `Not offered: the Round is <panel state>.`). `/api/admin/state` `round` now carries `pausedAt` (number or null); the Round bar's Time left shows `endsAt - pausedAt` while Paused. Panel: Pause and Resume buttons with no confirm tap (`ConfirmControl` without a `question` presses at once), and the line "Enter the paper log at HQ before you resume." above Resume.

Not verified:
- **Firestore code never run**: the Pause/Resume transactions through the real `runCommand`, and `targetsHeld(db, m)` in `src/store/rounds.ts`. The integration box (second Pause/Resume refused as stale) is left unticked; the same races pass against in-memory stand-ins (`src/engine/pause.test.ts`, `src/web/app.test.ts`).
- Manual line 41 not run (needs Telegram). The panel builds; not looked at in a browser.

Decisions for later tickets:
- Resume calls `rotationStep` with the Round as it will be after Resume (state In play, re-anchored, `endsAt` shifted) and `due = n + 1`; the guard holds because the stored `currentRotation` is still `n`. Each Target message from the step gets `▶️ Back on.` prepended; every other Roster player gets `▶️ Back on.` alone. Round writes: `state`, `anchorAt`, `anchorRotation`, `pausedAt: null`, `endsAt`, plus the step's `currentRotation` and `ring`. `pausedFrom` is left stored (harmless, as in Wrap-up from Paused).
- `resume` refuses a Pause from a Safe period (`pausedFrom !== 'In play'`): ticket 37 adds that branch (`resumeAnchors` already gives `anchorRotation = n`, which `rotationStep`'s guard would refuse, so 37 must replay it without the step or relax the guard).
- `endsAt` is shifted in either mode (`shortcut:` comment in `resume`): the Battle Royale ticket must skip it if its Round has no `endsAt`.
- **Targets held in the queue**: `createSendQueue(api, recordTargetSent, targetsHeld)` reads `targetsHeld(m)` just before sending any message with `targetRotation`; true drops it. `main.ts` passes `targetsHeld(db, m)` = the Round `m.roundId` is not In play (one document read per Target message). So Target messages queued before a Pause (or a Wrap-up) are not sent. A failed read sends the message anyway. Ticket 39 can extend this check with its `currentRotation > k` rule. A Kill-by-scan message carrying an inherited Target is dropped whole if a Pause lands while it waits (the "✅ ... is down" line goes with it).
