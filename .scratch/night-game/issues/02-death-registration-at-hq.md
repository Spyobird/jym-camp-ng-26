# Death registration at HQ

Type: grilling
Status: resolved
Blocked by: 08

## Question

How does a GM at one of the three HQs register a dead player so the Kill is credited to the right Hitman, and how is a wrong entry undone? Decide the operator surface (Telegram admin commands or a web page), how the dead player is identified, and what happens when two HQs act at once.

From [Target assignment rules](01-target-assignment-rules.md): HQ needs two inputs, not one. Besides registering a death, a GM marks a Deathmatch player as returned from Jail so they join the ring at the next Rotation. A Kill may have to be credited to an earlier Hitman than the current one when the walk to HQ straddled a Rotation, so decide how the GM picks the right Hitman.

## Comments

2026-11-27, grilling round 1 (provisional):

- GMs get a GM-only web page, not Telegram admin commands. Holds whichever entry flow wins, since undo and "returned from Jail" need it.
- Who enters a death is undecided between HQ GM, player self-report, and a QR scan by the Hitman. Parked on [Death entry flows](08-death-entry-flows.md).
- Identifying the dead player by name plus photo is the leaning, not settled; a QR flow would make it moot.
- If HQ enters the death, the current Hitman is preselected with the previous two Rotations' Hitmen as alternatives. Crediting can only be automatic under the QR flow.

2026-11-28, after [Death entry flows](08-death-entry-flows.md) (provisional): the Hitman's QR scan is the main entry and repairs the ring on the spot; HQ entry is the fallback. This ticket now also has to decide:

- What a GM does when an already-scanned player reports at HQ (confirm, or nothing), and whether that report stays compulsory.
- What happens to a scanned Kill if the dead player never reaches HQ.
- The fallback entry itself: dead player found by name and photo, puller picked from recent Hitmen.

2026-11-29, from [Battle Royale additions](05-battle-royale-additions.md) (provisional): HQ entry needs a "no Kill credited" option, for a death the Night Guard gives a player caught in a closed Zone. HQ entry also stays open during the Safe period for pulls made before it began. Final arena deaths are a separate admin panel action (tap the dead player, no puller).

2026-11-29: [Join flow](09-join-flow.md) dropped the photo for now, so HQ finds a dead player by name only.

2026-12-07, from [Scan refusals and code lifetime](13-scan-refusals-and-code-lifetime.md) (provisional): HQ entry must be able to credit a Kill to a Hitman who is now dead (they pulled, then were pulled before scanning; their scan is refused). It is also where a death lands when a code was minted after a Rotation for a pull made before it, and when a scan is refused as late.

2026-12-08, grilling round 2 (provisional):

- A scanned death is complete: no HQ confirmation, nothing pending if the player never arrives. The panel shows a scanned player as already dead.
- HQ entry has no preselected puller. The GM picks from the dead player's Hitmen of this Rotation and the two before, "someone else" (whole Roster) or "no Kill". The pick is not checked.
- Two corrections on any recorded death: Change puller (moves or removes the credit, ring untouched) and Revive (deletes the death and its Kill; the player rejoins at the next Rotation; the old ring is not rebuilt).
- Same death recorded twice: first write wins, the second is refused with the existing record shown.
- Returned from Jail: a "Returned" button per dead Deathmatch player; they join at the next Rotation; undoable until then.

2026-12-08: point 9 of the answer is amended by [GM round controls](14-gm-round-controls.md). Deaths stay editable through Wrap-up and lock when a GM presses Confirm result, not at the moment play stops.

## Answer

2026-12-08. Provisional until the planning committee agrees. No new ADR: [ADR 0002](../../../docs/adr/0002-ring-repaired-at-the-hitmans-scan.md) already covers the fallback path.

1. **Surface**: the web admin panel, one screen shared by all three HQs. A name search at the top; the Roster below with each player marked alive, dead or waiting and the action that fits (Enter death, Returned, Revive); a list of this Round's deaths, newest first, showing dead player, puller, time and "scan" or "HQ", each with Change puller. No per-HQ view and no record of which GM acted. Layout beyond this is for the spec.
2. **Every dead player reports to HQ.** This is a ground rule the system assumes and does not enforce; the route a dead player walks is outside this map.
3. **A scanned death is complete.** There is no HQ confirmation step and nothing pending if the player never arrives. When a scanned player reports, the panel shows them as already dead ("scanned by Ana, 21:42") and the GM does nothing.
4. **HQ entry** (new glossary term): the GM finds the dead player by name and asks who pulled them. Nothing is preselected. The choices are the dead player's Hitmen of this Rotation and the two before, each labelled with its Rotation; "someone else", a search of the whole Roster, for paper-log entries older than that; and "no Kill". The pick is not checked against past Targets, and the puller may be dead by now. The ring is repaired as it stands at entry.
5. **Who cannot be entered**: a player already dead, a Deathmatch player marked Returned and waiting at HQ, and anyone when no Round is running. Each refusal shows why. HQ entry stays open during a Pause and a Safe period.
6. **Messages**: an HQ entry sends what a scan sends. The dead player gets the death message, the credited puller (if any) gets "Kill recorded", and the dead player's current Hitman gets their inherited Target at once.
7. **Change puller**: moves or removes the Kill credit on any death of the current Round, scanned or entered, and leaves the ring alone. The old and the new puller are both told.
8. **Revive** (new glossary term): deletes a player's current death and its Kill. The player is told they are alive and rejoins the ring at the next Rotation; the old ring is not rebuilt, so the Hitman who inherited a Target keeps it until then. Works in both modes. Offered only while the player is still dead: once a Deathmatch player is marked Returned, the only fix left for that death is Change puller to "no Kill".
9. **After the Round ends** nothing is editable.
10. **Same death twice** (two HQs, or an HQ and a scan): first write wins. The second is refused with the existing record shown, and the GM uses Change puller if the first was wrong. No locking, no "someone else is editing" notice.
11. **Returned from Jail**: a "Returned" button on each dead player of a Deathmatch Round. A tap puts them in the ring at the next Rotation and the bot tells them to wait at HQ for their Target. A mistaken tap can be undone until that Rotation. The system does not track the Jail.

Glossary: HQ reworded; HQ entry and Revive added to `GLOSSARY.md`.
