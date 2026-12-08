# Namelist on the admin panel: CSV import, Add entry, Edit name

Type: task
Status: resolved

## Goal

A GM imports the camp sign-ups as a CSV and sees every Namelist entry in a Namelist area on the admin panel. They can add an entry by hand and edit an entry's name. Duplicate names are refused. Joining is unchanged for now: players still join by typing a name until [Join by claiming a Namelist entry](45-claim-by-name-search.md).

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md).

**Environment limits**: Java here is 1.8, so the Firestore emulator cannot run. Firestore code is untested locally. Write the emulator tests anyway; they skip without `FIRESTORE_EMULATOR_HOST`. Put the rules in pure functions and test those, and test the routes against an in-memory stand-in (the pattern in `src/web/app.test.ts`). Nothing is deployed by an agent.

**Store**: new `src/store/namelist.ts`.
- `namelist/{entryId}` with a Firestore auto-ID: `name`, `nameKey`, `claimedBy: null`, `photoAt: null`, `photoFileId: null`, `claimFlags: []` (spec, Proposed data model). Only `name` and `nameKey` are used in this ticket; write the rest with their empty values.
- Move the `nameKey` function (whitespace removed, lowercased) from `src/store/players.ts` to here. `players.ts` imports it until ticket 45 deletes the typed-name join.
- One pure name rule for all three controls: trim; refuse empty; refuse over 60 characters; refuse a `nameKey` another entry holds, naming that entry. An entry's own name in a new case or spacing is allowed. Keep emoji and other characters as typed.
- **Import**: a pure parser and planner. UTF-8 with or without a BOM, CRLF or LF, a header row with a `name` column (match the header ignoring case and surrounding spaces), quoted fields with commas and doubled quotes, other columns ignored. A file with no `name` column is refused whole, with the reason. Each row whose name passes the rule adds an entry. Rows that are empty, over 60 characters, or match an existing entry or an earlier row are skipped and listed back with their row number and reason. An import never changes or removes an existing entry. Write it in one transaction that reads every entry, so two imports at once cannot add the same name twice. Default, not in the spec: refuse a file with more than 400 rows (Firestore's 500-write limit per transaction; camp is about 50).
- **Add entry**: one transaction: query the same `nameKey`, then write.
- **Edit name**: one transaction: read the entry and the same-`nameKey` query, then write `name` and `nameKey`. Nobody is messaged. Updating a claimed player's name copy is ticket 45's (no claims exist yet).
- No delete control (spec: there is none).

**Live cache**: `src/store/live.ts` gains a `namelist` listener; `LiveState` gains `namelist: Record<string, Entry>`.

**Routes** in `src/web/app.ts`, behind the passcode:
- `GET /api/admin/state` gains `namelist`: each entry's `id`, `name`, and for now `joined: false`.
- `POST /api/admin/namelist/import` with the CSV text; answers the number added and the skipped rows.
- `POST /api/admin/namelist` `{ name }` (Add entry). `POST /api/admin/namelist/:id/name` `{ name }` (Edit name). 400 empty or too long, 404 unknown entry, 409 `"<holder> already has that name."`.

**Panel** (`web/admin.tsx`): a Namelist area (spec, Screen layout, area 6): every entry with its name and "not joined"; a "Not joined only" filter; a CSV file input that shows the added count and the skipped rows; an Add entry form; Edit name inline on each row (reuse the HQ desk's rename form). All are offered in every Round state, with no confirm tap. It refreshes as the rest of the panel does. The HQ desk's Rename stays until ticket 45.

## Not in scope

- Photos and the Registration desk page: [Registration desk page](44-registration-desk-and-photos.md).
- Claims, the Telegram account on a row, claim flags and Dismiss flag, Edit name updating a player's name copy, removing Rename: [Join by claiming a Namelist entry](45-claim-by-name-search.md).
- Deleting an entry: not in the spec.

## Spec sections

In [spec.md](../spec.md):
- Domain model: Namelist, player and Roster (first two bullets)
- Admin panel: Screen layout (area 6); Control availability (Import Namelist, Add entry, Edit name); Namelist and Roster management (Import Namelist, Add entry, Edit name, no delete)
- Architecture: Proposed data model (`namelist`)
- Live updates (the `namelist` listener)
- Operations on the night: Before camp

## Acceptance

- [x] Unit test, parser: BOM, CRLF, quoted name with a comma, doubled quotes, `Name` header in another case, extra columns ignored; a file with no `name` column refused whole.
- [x] Unit test, planner: empty row, a 61-character name, a duplicate of an existing entry and a duplicate of an earlier row are skipped and listed with row number and reason; the rest are added.
- [x] Unit test: planning the same file twice adds nothing the second time.
- [x] Unit test, name rule: another entry's name in another case and spacing is refused and names the holder; the entry's own name in a new case is allowed; empty and over 60 refused.
- [x] Route tests (in-memory stand-in): import, Add entry and Edit name answer as above; `/api/admin/state` lists the entries; every route is 401 without the session.
- [ ] Emulator tests written (skip without `FIRESTORE_EMULATOR_HOST`): two Add entry calls with the same name at once leave one entry; two imports of the same file at once add each name once. Unticked until run.
- [x] Manual, Chrome against the app with a stand-in store: import a CSV, see the entries and the skipped list; Add entry; Edit name refused when taken; the filter works.
- [x] Existing tests still pass; typed-name joining still works.

## Open questions

- **CSV format** (spec Open questions, Namelist and photos 9): confirmed by the user on 2026-12-08, build as the spec says: one `name` column, names unique.
- **Name validation** (Telegram bot 10): does not block; build the spec's default (trim, skip empty, 60-character cap, keep odd characters). Applying the same cap to Add entry and Edit name is a default, not in the spec.
- **400-row cap on import**: a default, not in the spec.

## Comments

2026-12-08: Built. `src/store/namelist.ts` holds `Entry`, `nameKey` (moved from `players.ts`, which now imports it), `newEntry(name)`, the name rule `checkEntryName(typed, entries, ownId?)` (results `empty` / `tooLong` / `taken {holder}` / `accepted {name, nameKey}`), `parseCsv`, `planImport(text, entries)` (`{refusal}` or `{added: string[], skipped: {row, name, reason}[]}`; row numbers count the header as row 1, as a spreadsheet shows them) and `namelistStore(db)` with `importCsv`, `add`, `editName` (`unknown` for a missing entry). `createApp` takes a new `namelist: Namelist`; `LiveState.namelist` is fed by a `namelist` listener. Routes: `POST /api/admin/namelist/import` (raw CSV body; 200 `{added, skipped}`, 400 `{error}` for no name column or over 400 rows), `POST /api/admin/namelist` and `POST /api/admin/namelist/:id/name` (`{name}`; 400 empty or too long, 404 unknown entry, 409 `"<holder> already has that name."`); `/api/admin/state` gains `namelist: [{id, name, joined: false}]`.

- The 60-character cap counts code points (`[...name].length`), so an emoji counts once.
- Skipped reasons: `empty`, `over 60 characters`, `already on the Namelist as <name>`, `same name as row <n>`.
- `photoAt` is typed `number | null` (epoch ms, like the Round fields); ticket 44 may change it. `claimFlags` is typed from the spec's `{at, telegramName, username}`.
- For ticket 45: `joined` in `/api/admin/state` is hard-coded false; the "Not joined only" filter therefore hides nothing yet. Edit name does not touch `players` yet.
- Unverified: the Firestore code (`namelistStore`'s three transactions and the `namelist` listener in `liveCache`) never ran; the two emulator tests in `src/store/namelist.test.ts` are written and skip without `FIRESTORE_EMULATOR_HOST`. The manual check ran in Chrome against `createApp` on an in-memory stand-in store (import, re-import adding nothing, skipped list, Add entry with an emoji, a refused Add, Edit name refused, the filter toggle).
