# Admin panel: Portal labels, Ask again and whistle reminders

Type: task
Status: resolved
Blocked by: 02

## Goal

GMs can see who plays on the Portal, know what Ask again does to them, and are reminded to whistle, beside Pause and in the Broadcast confirm step, when some phones will not buzz.

## Scope

Rules are in [spec.md](../spec.md), Admin panel; vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). A Portal player is a player whose `chatId` is `null`; their `telegramName` is `Portal` and their `username` is `null`.

**Environment limits**: never call the real Telegram API, never touch the deployed database, never deploy.

**State** (`src/web/app.ts`, `GET /api/admin/state`): a Roster row gets `portal: true` when the player's `chatId` is `null`. Leave the field out for everyone else (`undefined` drops out of the JSON), so the existing exact-match tests stand. Ticket 02 already put `portal: true` on the Namelist entries.

**Panel** (`web/admin.tsx`):

- Add `portal?: boolean` to the Roster row in the `State` type.
- `HqDesk`: the column heading **Telegram** becomes **Account**. The cell needs no change: `accountText` already gives "Portal" for a Portal player.
- `HqDesk`, **Ask again** on a Portal player asks: `Cancel <name>'s Portal link? They will need to scan a new one.` A Telegram player's question does not change. The press is the same route, and ticket 02 already makes it clear the `portalKey`.
- **Whistle reminder**: a pure function `whistleReminder(portalCount: number)` in a new `web/whistle.ts`, tested like `web/countdown.ts`. It is `''` for 0, otherwise `1 Portal player won't be buzzed: whistle` or `6 Portal players won't be buzzed: whistle`. The count is the Roster rows with `portal`, dead players included, since both messages go to the whole Roster.
- **Broadcast** (`BroadcastArea`): the confirm step shows the reminder under "Send to N players?". N stays the whole Roster.
- **Pause** (the Round bar area): the reminder is a line of text beside the Pause button, shown whenever the button is and there is a Portal player on the Roster. Pause stays one press: its `ConfirmControl` gets no `question`, and `src/engine/controls.ts` does not change.

`/api/admin/state` lists fields one by one and must keep doing so, so no `portalKey` gets out (ticket 02 tests it).

## Not in scope

- The desk page's QR codes, "Joined on the Portal" and Show sign-in link: [Personal link and joining](02-personal-link-and-joining.md).
- Reminders on any other control. GMs whistle for Zones, the Safe period and the end of play from the runbook.
- The Remove question, and the Namelist table's Joined column (it already reads "Portal").
- The runbook and the night-game spec: [Runbook, spec and checklist](07-runbook-spec-and-checklist.md).

## Spec sections

In [spec.md](../spec.md):
- Admin panel, and Changing between Telegram and the Portal
- Decisions 7 and 12

## Acceptance

- [x] Route test (`src/web/app.test.ts`): with one Telegram and one Portal player on the Roster, only the Portal player's row has `portal: true`, and the Telegram row has no `portal` field.
- [x] Unit test (`web/whistle.test.ts`): 0 gives `''`; 1 and 6 give the exact lines above.
- [x] Manual, Chrome with in-memory stand-ins, with 2 Portal players: the Account column; both Ask again questions; the Broadcast confirm with the reminder and the full count; the reminder beside Pause, which still acts on one press. With no Portal player there is no reminder in either place.
- [x] CHANGELOG line under Unreleased, Added.
- [x] Existing tests still pass (`npm run build` and `npm test`).

## Comments

- 2026-12-29, built:
  - `src/web/app.ts`: `portal: true` on a Portal player's Roster row. Its route test fails without it.
  - `web/whistle.ts`, `web/admin.tsx`, `web/style.css`: the Account column, the Portal player's Ask again question, and the whistle reminder beside Pause and in the Broadcast confirm step. `ConfirmControl` is unchanged and Pause stays one press.
  - Browser checks: headless Chrome at 1280 x 800 and 390 x 844, driven by a script, against `createApp` with an in-memory game and made-up names. With 0, 1, 2, 6 and 100 Portal players, Pause and End Round now stay in exactly the same place and nothing scrolls sideways because of the reminder; at 390 px the text wraps to two lines when it is long. Both Ask again questions were confirmed, and the count followed. A Pause that fails shows its error under the button, which does not move.
