# Battle Royale Zones: warnings, closures, Close early, Hold

Type: task
Status: resolved
Blocked by: 35

## Goal

In a Battle Royale Round, Zones are warned one Rotation before they close and close on their Rotation tick, in the same bot message as the new Target and on the TV board. GMs can Close a Zone early and Hold it from the panel's Zones area.

## Scope

Vocabulary is in [GLOSSARY.md](../../../GLOSSARY.md); the rules are in [spec.md](../spec.md).

**Conventions this ticket relies on** (from the ticket plan):

- Every state-changing action goes through `runCommand` in `src/store/` ([Set up and start a Deathmatch Round](23-start-deathmatch-round.md)): one Firestore transaction, a pure engine function, then either a refusal (reason plus current state) or writes plus outbound messages. The Zone rules are pure functions in `src/engine/` with vitest unit tests.
- The Rotation step from [Rotation driver](24-rotation-driver.md) runs, in order: (1) Waiting players join the ring; (2) a hook for Battle Royale events, a no-op until now; (3) if the phase has Targets, reshuffle and send each player in the ring their Target. This ticket fills step 2 for Zones. [Final arena triggers and the Safe period](37-safe-period.md) adds the Safe period branch to the same hook.
- Message text lives in `src/bot/messages.ts`, verbatim from the spec, stand-ins filled from live data.
- Control availability comes from the table in `src/engine/phase.ts`; Close Zone early and Hold Zone are Battle Royale only, In play only, no confirm tap.
- The TV board is one pure view function over the cached state ([TV board](25-tv-board.md)); add the Zone rows there.
- "Everyone" is every Roster player in any state, NPCs and Not-in-this-Round players included.

**Zone state**: `round.zones`, per Zone in list order: its effective closing Rotation (starts at the setting, moved by Close early and Hold), when it was warned, and when it closed. Store the Rotation number of the warning and of the closure (null if not yet) rather than plain booleans, so the board can tell which announcements belong to the current Rotation.

**At each Rotation step with number `r`** (spec, Battle Royale rules, Zones):

- every open Zone whose closing Rotation is `r` closes, and the closure is announced;
- every open Zone whose closing Rotation is `r + 1` is warned (including a Zone already warned once and then held: it is warned again, see Hold).
- Closures happen only on a tick, never on a button press.
- This also runs for Rotation zero, which [Battle Royale Round](35-battle-royale-round.md) fires at Start, not the driver: a Zone closing on Rotation 1 is warned in the Round start message.
- It also runs on the fresh Rotation at Resume and at a Revive that reopens play, since both run the Rotation step. Because closures are keyed to Rotation numbers, they shift with the Resume grid; nothing extra is needed.
- No step runs in Paused, Final arena, Wrap-up or Ended, so Zones do not change there.

**Messages** (spec, Message catalogue, Battle Royale broadcasts; Delivery rules):

- One message per player per Rotation: Zone lines first, then the Target block. Closure line before warning line when both fall on one Rotation (default, see Open questions).
- Players in the ring get the Zone lines above their Target block (or above the Round start text at Rotation zero). Everyone else, NPCs included, gets the Zone lines only.
- Warning, verbatim: `⚠️ Field closes in 5 minutes. Get out now.`
- Closure, verbatim: `⛔ Field is closed. Still open: Hall, Courtyard.`
- Example with a Target:

```
⚠️ Field closes in 5 minutes. Get out now.
🎯 New Target
Dee M
```

- Lines for cases the spec does not word (defaults, not in the spec; Handler voice, flagged for the user to review):
  - two or more Zones closing on one Rotation: `⛔ Field and Hall are closed. Still open: Courtyard.`
  - two or more Zones warned on one Rotation: `⚠️ Field and Hall close in 5 minutes. Get out now.`
  - a closure that leaves no Zone open: `⛔ Courtyard is closed. No Zones left open.`

**Close Zone early** (the next Zone to close, which is the first open Zone in list order; In play only):

- Its warning goes out at the next Rotation and its closure at the one after: its closing Rotation becomes `currentRotation + 2` if that is earlier than its current one. Never instant.
- Does nothing if that Zone's warning is already out. Say so on the panel rather than silently ignoring the press.
- Later Zones keep their Rotations.

**Hold Zone** (the next Zone to close; In play only):

- Each press moves that Zone's closing Rotation and every later Zone's back by one Rotation. No cap.
- A Zone held after its warning went out has its warning cleared, so it is warned again at the tick before its new closing Rotation. No separate hold announcement (default, see Open questions).
- Holding the last Zone delays a schedule-triggered Final arena (that trigger is [Final arena triggers and the Safe period](37-safe-period.md)).

**Admin Zones area** (Battle Royale only): every Zone in order with its closing Rotation; closed Zones struck through; the next Zone to close marked when its warning is out; the Close Zone early and Hold Zone buttons.

**TV board** (extend the view from [TV board](25-tv-board.md)):

- Top strip: the Zone list in order, closed Zones struck through.
- On a warning Rotation: announcement "Field closes at the next Rotation", with that Zone highlighted as next to close.
- On a closure Rotation: announcement "Field is CLOSED", with the Zones still open listed; the Zone struck through.
- The announcement is derived from the stored warning and closure Rotations, so it clears at the next tick.

**Caught in a closed Zone**: the system records nothing. A Night Guard death is an HQ entry with "no Kill" ([HQ entry, death list and first write wins](28-hq-entry.md)); nothing to build here.

## Not in scope

- The schedule trigger, and closing every remaining Zone silently when the Safe period starts: [Final arena triggers and the Safe period](37-safe-period.md).
- Start Final arena and its undo (they sit in the Zones area but belong to [Final arena triggers and the Safe period](37-safe-period.md)).
- Battle Royale setup fields, including the Zone list entry and its validation: [Battle Royale Round: setup, NPCs, living count, last one standing](35-battle-royale-round.md).
- Any map, location or enforcement of Zones (spec, Out of scope).

## Spec sections

In [spec.md](../spec.md):

- Battle Royale rules: Zones
- Domain model: Zone
- Round lifecycle and the Rotation clock: Rotation tick (step 2)
- Admin panel: Screen layout (Zones); Zone controls (Close Zone early, Hold Zone)
- Message catalogue: Battle Royale broadcasts (Zone warning, Zone closure, the note under the table); Delivery rules
- TV board: Layout regions (top strip); By Round state (closure warning and closure rows)
- Open questions: Game engine rules 2; Telegram bot 15; Admin panel 12 and 13

## Acceptance

- [x] Unit tests for the step hook: a Zone closing at `r` closes at step `r`; a Zone closing at `r + 1` is warned at step `r`; a Zone closing on Rotation 1 is warned at Rotation zero.
- [x] Unit test: closure and warning on one Rotation produce the closure line first.
- [x] Unit test: players in the ring get Zone lines then the Target block in one message; NPCs and Not-in-this-Round players get the Zone lines only.
- [x] Unit tests for Close early: moves the closing Rotation to `currentRotation + 2`; does nothing once warned; later Zones unchanged.
- [x] Unit tests for Hold: moves the Zone and every later one by one per press; a Zone held after its warning is warned again at its new warning Rotation.
- [x] Unit test for the collapsed tick (default): step `r` after an outage closes every open Zone with closing Rotation `<= r` in one closure line and warns those at `r + 1`.
- [x] Unit test: after a Pause and Resume, the next Zone closes on the same Rotation number as before, one Rotation later in wall-clock time.
- [x] Unit tests for the board view: the warning and closure announcements, highlight and strike-through.
- [ ] Manual, localhost, [test-checklist.md](../test-checklist.md) line 51, board half: the board shows the Zones at Round start.
- [ ] Line 52: one Rotation before a Zone closes, the warning arrives on every phone (above the Target for living players); on the closing Rotation the Zone shows closed on the board and in the message.
- [ ] Manual: press Hold, then Close early, and check the Zones area and the next messages match.

## Open questions

- **Bot 15 and admin 12, closure and warning on one Rotation, and a hold after a warning** (default to build; the user may overturn it): the closure line goes before the warning line; a held Zone's warning repeats at its new warning Rotation (the spec's tick rule), with no separate hold announcement.
- **Engine 2 and admin 13, collapsed tick after a restart** (default): the collapsed step at Rotation `r` closes every open Zone with closing Rotation `<= r` (one closure line listing them) and warns those at `r + 1`.
- **New message lines** (defaults, not in the spec): the multi-Zone closure and warning lines and the "No Zones left open" line above are drafts in the Handler voice for the user to review.

## Comments

Built without Telegram or the Firestore emulator. New: `src/engine/zones.ts` (`zoneStep(zones, r) -> { zones, lines }`, `withZoneLines(messages, lines, game, roundId)`, `closeZoneEarly(game)`, `holdZone(game)`), tests in `src/engine/zones.test.ts`.

Not verified:
- Manual lines (test-checklist 51 board half, 52, Hold then Close early on a phone) not run: they need Telegram. The panel's Zones area and the board's Zone strip build but were not looked at in a browser.
- The two routes are not covered by `app.test.ts` (thin wrappers over `runCommand`, like the others).

Decisions for later tickets:
- **State**: `round.zones: ZoneState[]` (`{ name, closesOnRotation, warned: number | null, closed: number | null }`, in list order), written whole at Start and at every step and Zone control (Firestore merge replaces the array). Absent on Deathmatch Rounds. Open Zones are always a suffix of the list.
- **Step 2** in `rotationStep` runs `zoneStep` whenever `round.zones` exists, in any phase that steps (also Safe period, where ticket 37 should already have closed every Zone, so it is a no-op). Ticket 37: close the remaining Zones by setting `closed` (no lines), and the schedule trigger can read the last Zone's `closesOnRotation` (Hold moves it).
- **Messages**: Zone lines join with `\n` above each Target message (and above the Round start text at Rotation zero); every Roster player without a Target message gets the lines alone, NPCs and Not in this Round included. Target messages carrying Zone lines set `textIfHeld` to the lines, so a held Target still delivers the broadcast. On Resume or a reopening Revive the order is `▶️ Back on.`, Zone lines, Target.
- **Message functions**: `zoneWarning(names)`, `zoneClosure(names, stillOpen)` in `src/bot/messages.ts`. Multi-Zone lists use `Intl.ListFormat('en')` ("Field, Hall, and Courtyard" for three); "Still open" lists with commas as the spec example does.
- **Close Zone early** refusals: `<Zone>'s warning is already out: it closes at Rotation N.`; also refused (not in the spec) when `currentRotation + 2` is not earlier: `<Zone> already closes at Rotation N, the earliest it can.` Both controls: `Not offered: the Round is <state>.` outside Battle Royale In play, `Every Zone is closed.` with no open Zone. Hold clears `warned` on every Zone it moves.
- **Routes**: `POST /api/admin/close-zone-early`, `POST /api/admin/hold-zone`; `/api/admin/state` `round.zones` is the stored array.
- **Board**: `BoardView.zones: { name, closed, next }[] | null` (`next`: open with its warning out). The In play announcement is derived from `currentRotation`: `Field is CLOSED. Still open: Hall, Courtyard` (or `No Zones left open`), then `Hall closes at the next Rotation`, joined with `. ` when both fall on one Rotation.
