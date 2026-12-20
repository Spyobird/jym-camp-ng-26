# Rotation length as a Round setting

Type: task
Status: resolved
Blocked by: 24, 35, 37

## Goal

The Rotation length stops being a fixed five minutes and becomes a setting on the setup form, in both modes, stored on the Round. A rehearsal can run at one-minute Rotations instead of waiting five minutes for each tick, and a GM can choose the pace on the night. Five minutes stays the default.

## Scope

Rules are in [spec.md](../spec.md) (Settings, Round lifecycle, Round setup); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md).

Decided with the user on 2026-12-09:

1. A whole number of minutes from 1 to 15.
2. Prefilled as 5 when there is no last Round of that mode.
3. Remembered per mode, with the mode's other settings.
4. Start refuses a Deathmatch time limit that is not longer than the Rotation length. A limit that is longer but not a multiple is allowed.
5. Fixed for the Round: no control changes it once the Round has started.
6. A Round stored with no length runs at five minutes. No migration.
7. The four messages that said "5 minutes" (both Round start messages, the Zone warning, the ceasefire) substitute the number and nothing else; "1 minute" is singular.
8. Only the Start confirm step names the length. The Round bar and the board are unchanged.
9. Start checks the Rotation length first in both modes, then the mode's other settings; in Deathmatch the "longer than the Rotation length" check comes last.
10. No ADR: the spec gave no reason for fixing the length, so there is none to record against.

Unchanged: the 2-minute code lifetime, a code's binding to the Hitman at mint time (checklist line 42 will come up more often at short lengths), the recent Hitmen list of the last two Rotations, Zone closures and the Safe period counted in Rotations, and Resume dealing a full Rotation.

Checklist: lines 36 and 73 now speak in Rotations instead of minutes, and ticket 41's note on line 64 with them. One line is added at the end (line 79), so no existing line number moves: a Round at 5-minute Rotations left untouched for three Rotations, so the camp-night length is still exercised when the rest of a rehearsal runs short.

## Acceptance

- Engine tests in `src/engine/rotationLength.test.ts` cover the grid at a stored length and at none, both modes' stored and remembered settings, every refusal and its order, and the four messages and the board's ceasefire line.
- By hand, not yet done: on the admin panel the field prefills per mode, the confirm step reads "Start a Deathmatch Round of 30 minutes, 3-minute Rotations, with N players on the Roster?", and a Round at 1 minute deals a Target each minute.

## Comments

2026-12-09: implemented by a coding agent on branch `rotation-length`. The whole suite passes; the setup form was built but not opened in a browser, so the second acceptance line is still open for the rehearsal.
