# Fix: engine edge cases and misleading messages

Type: task
Status: resolved

## Goal

No player is told something untrue, and no GM mistake leaves a Round that cannot be finished properly. From the 2026-12-29 review; each item was reproduced there. Reproduce it again as a failing test before fixing it. Changed wording is for the user to review: list each old and new line in the Comments.

## Scope

1. **A dead owner is told "You're still alive"** (`src/engine/scan.ts`): on a refused scan, send a dead owner nothing.
2. **A second Start tap makes a good Kill look failed** (`scan.ts`): when the code is used and this scanner is its Hitman, answer only the scanner, `✅ That one is already on the record, 47.`, before every other check.
3. **A code outlives its owner's death** (`scan.ts`): refuse a code minted before the owner's latest recorded death as "Code expired or used" (`currentDeath` in `death.ts`).
4. **A removed Hitman can still score** (`scan.ts`): refuse a scanner whose participant is `removed`, as "Not your Target". A Waiting Hitman is unchanged.
5. **A pull just before a Rotation reads as a wrong pull** (`messages.ts`, Not your Target): add to the scanner's line that a pull made before the new Target goes to HQ, and to the owner's line that they report to HQ if their sash was pulled.
6. **Revive promises a Target that may never come** (`messages.ts`, `corrections.ts`, and the reopening Revive): promise one only when a Rotation will deal it.
7. **Resume from a paused Safe period says only "We are live again"** (`src/engine/pause.ts`): add the Safe period message under it.
8. **A Safe period that starts late is cut short** (`safePeriod.ts`, `round.ts`): after an outage it must still last one full Rotation from when it starts, as its message says.
9. **A Final arena trigger number at or above the Roster count** (`battleRoyale.ts`) forces the arena at the first death with no undo: refuse Start with a clear reason.
10. **Remove or Ask again on the last living player** in a Battle Royale Wrap-up reached by last alive (`roster.ts`) leaves no true result: refuse with a reason.
11. **Undo Start Final arena while Paused** (`controls.ts`): offer it, as the spec's rule says ("until the Safe period starts").
12. **Tests**: HQ entry's Kill message goes to the puller's phone (`hqEntry.ts`).

Update the sections of `.scratch/night-game/spec.md` these change, and correct where the review found the text wrong and the code right: a Revive that reopens a last-alive Wrap-up goes to the Safe period; Change puller is not offered on arena deaths (Change puller section); ADR 0002 says "current Target" where the rule is the Hitman at minting; the glossary's Safe period and Pause say no Kill can be recorded, while HQ entry can record an earlier pull.

## Not in scope

- Any other rule, wording or control. The admin panel is ticket 55.

## Acceptance

- [x] A test for each of 1 to 12 that fails without its fix.
- [x] CHANGELOG lines under Unreleased.
- [x] `npm run build` and the repo's tests pass, the emulator ones included.

## Comments

- 2026-12-29, built. Items 1 to 11 each reproduced as a failing test before the fix. Item 12 was a gap in the tests only: the code already sent the Kill to the puller's phone, and the new test fails when that chat is changed.
  - Changed lines, for the user to review:

    | Message | Old | New |
    | --- | --- | --- |
    | Not your Target, to the scanner | `❌ No Kill. Ben K is a non-target. Leave them be.` | `❌ No Kill. Ben K is a non-target. Leave them be. If you pulled them before your new Target came, take them to HQ.` |
    | Not your Target, to the owner | `❌ That scan didn't count. You're still alive, 47. Get back to business.` | `❌ That scan didn't count. If your sash was pulled, report to HQ. If not, you're still alive, 47. Get back to business.` |
    | A second Start tap on a good Kill, to the scanner | `❌ That code is dead. Have your target show a fresh one.` | `✅ That one is already on the record, 47.` |
    | The same tap, and any refused scan of a dead owner's code, to the owner | the refusal's owner line | nothing |
    | Revive, when no Rotation will deal a Target, and a Revive that reopens play | `🕶 HQ has struck your death from the record. You're alive, 47. Target arrives at the next Rotation.` | `🕶 HQ has struck your death from the record. You're alive, 47.` |
    | Resume into a Safe period | `▶️ We are live again, 47.` | `▶️ We are live again, 47.` then, on the next line, `⚠️ Ceasefire. No Kills for 5 minutes. Every Zone is closed. Get to the Basketball Court: the Final arena is next.` |

  - New refusals on the panel: `The living count that triggers the Final arena must be below the Roster count, which is 5.` and, for Remove and Ask again, `Ben K is the last one standing: confirm the result first.`
  - Item 3 also covers an owner who is still dead: their Hitman now reads "That code is dead", no longer "a non-target".
  - Item 6: a Revive that reopens play makes no promise, because any Target is in the Resume message right after it.
  - Item 8: `src/driver.ts` passes its clock to `rotationStep`; the Safe period re-anchors the grid when it starts.
  - Item 9: the trigger number must be at least 2, so Battle Royale now needs three players on the Roster. A number one below the Roster count is allowed, and is still reached at the first death.
  - Left as they are, outside this ticket: Returned from Jail and Show my code while Waiting still promise a Target at the next Rotation, even when the time limit or the Safe period comes first.
- 2026-12-29, after review: a Battle Royale Start with fewer than three players is refused first, with `Battle Royale needs at least three players on the Roster; it has 2.` Web-portal ticket 05 and the Portal spec now use `scan`'s own "already on the record" answer. The test checklist and the spec's lines on a dead owner's code are corrected.
