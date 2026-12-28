# Fix: admin panel mistakes and lost connections

Type: task
Status: open

## Goal

An impatient tap or a weak signal never records the wrong thing, and a GM always knows whether something was saved. From the 2026-12-29 review; each item was reproduced there in a browser. Reproduce it before fixing it.

## Scope (`web/admin.tsx`, `web/style.css`; routes in `src/web/app.ts` only for tests)

1. **Battle Royale setup shows Deathmatch values** (trigger count 10, arena name "20") after switching Mode. Key the inputs, as the others are.
2. **A second tap on Arena death revives the player**, and one on Returned undoes it, because the opposite button appears in the same place. Revive and Undo Returned get a confirm step.
3. **A lost connection is hidden**: show "connection lost" while polls fail, as the board does.
4. **A failed Enter death or Change puller looks saved**: close the form only on success, keep the pick, show the error in the form.
5. **Repeat presses count twice** (Bonus Kill, Hold Zone and every other control): disable a control while its request runs.
6. **Start Round ignores edits made after pressing it**: lock the fields while confirming.
7. **A puller hidden by a new search still gets the Kill**: clear the pick when the search changes.
8. **A slow photo save wipes the next person's unsaved photo**: ignore a save's result for an entry no longer open, still report a failure by name, and show "Saving…".
9. **A join QR code that fails to load stays broken**: a message and a Retry button, for the Telegram and the Portal QR.
10. **Action buttons are off-screen on a 390 px phone**: nothing on the HQ desk needs sideways scrolling.
11. **Signing in with no connection shows nothing**: say so.
12. **Tests**: each admin control's route reaches its own command, pressed once each (Hold Zone and Close Zone early, Arena death, Undo Start Final arena, Rotation length), in `src/web/app.test.ts`.

The spec's Control availability table says Revive and Undo Returned have no confirm step: update it.

## Not in scope

- A dark theme, new controls, layout beyond item 10. Desk name search is ticket 56. Portal labels are web-portal ticket 06.

## Acceptance

- [ ] 1 to 11 checked in a real browser with made-up data, slow and failing requests included; what was tried is in the Comments.
- [ ] The tests in 12, failing when a route is swapped.
- [ ] CHANGELOG lines under Unreleased.
- [ ] `npm run build` and the repo's tests pass.
