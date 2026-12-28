# Fix: admin panel mistakes and lost connections

Type: task
Status: resolved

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

- [x] 1 to 11 checked in a real browser with made-up data, slow and failing requests included; what was tried is in the Comments.
- [x] The tests in 12, failing when a route is swapped.
- [x] CHANGELOG lines under Unreleased.
- [x] `npm run build` and the repo's tests pass.

## Comments

- 2026-12-29, built. Each item was reproduced on the old build and checked again on the new one, with the real pages in headless Chrome at 1280 x 800 and 390 x 844. The server was the real `src/web/app.ts` and engine on in-memory stores with made-up names; it could delay, drop or answer 502/503 to any request.
  - `web/admin.tsx`: every GM action goes through one hook, `useActions`, which keeps the running paths (each disables its own control) and gives one error text. No answer within 15 s (60 s for a photo) offers the control again. With no answer the text says the action may or may not have gone through, since a retry of a Bonus Kill or Hold Zone would count twice.
  - 1: switching Mode left "10" and "20" in the Battle Royale fields; now they are empty.
  - 2: a second tap in the same place sent `revive`, and undid a Returned; now it opens the confirm. `src/engine/controls.ts`, the code copy of the spec's table, says so too, with its test.
  - 3: "connection lost" shows on dropped and 502 polls within about 3 s, on hanging ones after 8 to 11 s, and clears by itself. (Polls that take 4 s did show the mark falsely at times: fixed below.) It floats, so it moves no button. It also shows when the page is first opened with no connection.
  - 4: with a dropped, a 503 and a slow 503 answer, the form stays open with its pick and the error; a retry saves. A form opened for another player meanwhile stays open.
  - 5: five quick taps on a 0.9 s answer sent five requests from every control but Broadcast; now one from each. Tried: every control in the spec's table except Returned, Undo Returned and Revive (same component), plus Add entry, both Edit names, Dismiss flag, Save photo and sign-in. Not tried: a repeat CSV import.
  - 6: all fields of both modes are locked while confirming, and open again on Cancel.
  - 7: a new search clears the pick and Save is disabled.
  - 8: a save that ends after the GM moved on leaves the next person's photo alone. A failed one shows "The photo of Nora New was not saved" on the desk and the panel until that entry has a new photo.
  - 9: both QR codes, dropped and 502, and the bot not connected: the reason and Retry, which loads the code.
  - 10: no sideways scroll at 390 px with No Round, a Deathmatch and a Final arena, with every form and confirm open. The Namelist table has the same phone layout, as it widened the whole page. At 1280 px a Namelist with a claim flag still pushes the right column off-screen during a Round, as before.
  - 11: no connection and a 502 each say so; a 502 no longer says "Wrong passcode".
  - 12: one route test presses the five; it fails when Hold Zone and Close Zone early, Start and Undo Start Final arena, or Arena death and Revive are swapped, or `rotationMinutes` is not passed on.
- 2026-12-29, review fixes in `web/admin.tsx`, each tried on the build before and after at 1280 px, and all but the polls at 390 px too:
  - A picture still shrinking when the GM opens the next entry is dropped. Before, it was offered and saved under the next person.
  - HQ desk failures are a list of their own, naming the player and the action, each closed by the GM. It sticks to the bottom of the screen, so it shows from any row of the desk and moves no button. The rows' `ConfirmControl`s feed it.
  - The poll uses `cache: 'no-store'`. With 4 s answers for 25 s the mark showed in 14 of 242 looks before, 0 of 243 after. One hung poll alone showed no mark before or after; with every poll hung it shows.
  - A slow Edit name save, on the HQ desk or the Namelist, no longer closes another person's form.
  - A success keeps what was typed since the press: Broadcast, Add entry (both places) and the Bonus Kill amount.
  - Add entry's message on the Registration desk shows on the search page only, so a failure is still there on the way back.
  - The spec's Admin panel section has the connection-lost mark. The route test also fails when Deathmatch ignores Rotation length.
- 2026-12-29, final review fixes, tried in headless Chrome on the build before and after, with `showModal` and `AbortSignal.timeout` removed and with both present. No old iPhone was tried.
  - `web/play.tsx`: without `showModal`, Show my code blanked the page. Now, at 360 x 640, the code fills the screen (`display: block` in the CSS), a QR reader reads it from a screenshot, and a tap or Close closes it.
  - `web/admin.tsx`: without `AbortSignal.timeout` the panel was blank. A small `timeout` function on `AbortController` replaces it, not `AbortSignal.timeout?.(`, which would set no limit and leave a control disabled while a request hangs. At 390 px a hung sign-in and a hung Pause were released after 15 s, and "connection lost" showed.
  - `vite.config.ts`: `build.target` is `safari15`. In the built files only the two `max-width: 700px` media queries change; the scripts are the same.
  - A failed Edit name on the Namelist shows its error in the open form, and with the name in the notice above, for a form closed since.
