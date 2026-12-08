# Join by claiming a Namelist entry (name search); Ask again becomes a Remove

Type: task
Status: resolved
Blocked by: 43

## Goal

A player joins by claiming their Namelist entry in the bot. They type their name, pick their entry from buttons if several match, answer Is this you? with Yes, and appear on the Roster with their Telegram account beside their Namelist name. One claim per entry: a second claim is refused and flagged on the entry's row, where a GM dismisses it. Ask again and Remove release the claim. The typed-name join and Rename are deleted in this ticket.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). Message text lives in `src/bot/messages.ts`, carried as written in the spec's Message catalogue, Joining and the Roster.

**Environment limits**: Java here is 1.8, so the Firestore emulator cannot run. Firestore code is untested locally; emulator tests skip without `FIRESTORE_EMULATOR_HOST`. Keep the rules in pure functions and test them; test the bot against stand-ins with a stubbed Telegram API, as `src/bot/bot.test.ts` does. Never call the real Telegram API. Nothing is deployed by an agent.

**No migration**: nothing is deployed (ticket 40 is open), so no `players` documents from the typed-name join exist outside a local emulator. Clear local data; do not write migration code.

### Data model

- `players/{telegramUserId}`: `chatId`, `entryId` (null after Remove or Ask again), `name` (a copy of the entry's name), `telegramName` (first and last name), `username`, `onRoster`, `joinedAt`. Drop `nameKey` and `joinState`. The engine's player ID stays the Telegram user ID.
- `namelist/{entryId}`: `claimedBy` (Telegram user ID or null) and `claimFlags` (`{ at, telegramName, username }` each) come into use.
- `Game.roster` entries (`src/engine/round.ts`) gain `entryId` and lose `awaitingName`. Update the read in `src/store/rounds.ts` and the roster built in `src/store/live.ts`. Delete the `awaitingName` check in `src/engine/code.ts`.
- `Outcome` gains `namelist?: Record<string, Partial<Entry>>`, merged into `namelist/{id}` by `runCommand`. Write only: a command's transaction never reads the Namelist (spec, Proposed data model).

### Claim

- One transaction (in `src/store/players.ts`, replacing `submitName`): read the entry, the account's player document, and the Round state (`config/current`, the Round, the account's participant), as `submitName` does today. A pure decision function, tested directly:
  - no such entry: Bad entry (ticket 46 sends Bad join link for it; a button for a vanished entry gets No match);
  - the account is on the Roster: Already on the Roster, with its Roster name;
  - the entry is claimed by another account: Already claimed, and append a flag to the entry's `claimFlags` in the same transaction;
  - otherwise: set `claimedBy`, write the player document (`telegramName` and `username` from the update's `from`), and write any participant `joinRound` gives (`src/engine/roster.ts`). The reply is `joinRound`'s: Joined, or a late joiner's, with [Show my code] as today.
- The engine needs no change for a late joiner: `joinRound` stays as is, including keeping a removed participant's Kills.

### Name search (bot)

- `/start` with no payload from an account not on the Roster: the Join prompt, reworded per the spec. No write: the bot keeps no join state.
- Any text that is not a command, from an account not on the Roster, is a search. A pure function implements the spec's match rule (whole name or any word starts with the typed text, ignoring case, runs of spaces as one) on the live cache's Namelist. The bot gets the cache (`createBot` gains it; reorder `src/main.ts` so the cache exists first). Answer per the table in Join flow, Name search: one unclaimed match → Is this you?; two to eight → Which one is you? with `pick:<entryId>` buttons; more than eight → Too many matches; only claimed matches → Already claimed, and flag every claimed match (one transaction); none → No match. Typed text shorter than 3 characters gets the Too many matches reply and flags nothing, unless it is an entry's whole name (decided by the user, 2026-12-08; spec, Match rule).
- Is this you?: the entry's name last, with `yes:<entryId>` and `no` buttons. In this ticket it is sent by name only; [Target photos](47-target-photos-and-kill-split.md) adds the photo.
- `pick:<entryId>` → Is this you? for that entry. `yes:<entryId>` → the claim above. `no` → Said no. Every join button from an account on the Roster → Already on the Roster. Answer the callback query first, as the `code` handler does.
- Accounts on the Roster: `/start` with no payload and typed text still get no reply (default from ticket 21).
- `/start <payload>` stays scan handling. The `join_` prefix is ticket 46's.

### Remove and Ask again

- `removePlayer` (`src/engine/roster.ts`) also releases the claim: the player write sets `onRoster: false` and `entryId: null` (no `joinState`), and the outcome writes `claimedBy: null` on the player's entry. Same transaction as the ring repair.
- Ask again is a Remove with the Ask again message (reworded per the spec) in place of Removed from the Roster. Build it as a parameter of `removePlayer`. The route `POST /api/admin/players/:id/ask-again` runs it through `runCommand`; delete `askAgain` from `src/store/players.ts` and its direct `send` in `src/web/app.ts`.
- Panel: Ask again gets a confirm tap, like Remove.

### Edit name and Rename

- Ticket 43's Edit name also writes `players/{claimedBy}.name` in the same transaction when the entry is claimed.
- The HQ desk's Rename becomes Edit name on the player's entry, using ticket 43's route. Delete `POST /api/admin/players/:id/rename`.

### Panel

- Namelist rows: the claiming account as Telegram name and `@username`, or "not joined"; the Not joined filter now filters. Each open claim flag shows the refused account's Telegram name, username and time, with a Dismiss flag button: `POST /api/admin/namelist/:id/flags/dismiss` with the flag's `at`. Ask again or Remove does not clear flags.
- HQ desk rows: the player's photo (ticket 44's route, by `entryId`), Namelist name and Telegram account side by side.
- Registration desk Find shows whether each match is claimed.

### Delete

- `src/store/players.ts`: `startJoin`, `submitName`, `decideName`, `checkName`, `rename`, `askAgain`, the `NameCheck` and `NameDecision` types, and `nameKey` on `Player` (the function lives in `src/store/namelist.ts` since ticket 43).
- `src/bot/messages.ts`: `nameTaken`, `nameAcceptedAfterAskAgain`.
- `src/bot/bot.ts`: the `submitName` text handler and the `startJoin` call.
- The tests of these in `src/store/players.test.ts`, `src/bot/bot.test.ts` and `src/web/app.test.ts`; rewrite them for the new flow.

**Old updates**: Telegram re-delivers up to 24 hours of updates. A replayed search re-runs the search; a replayed `yes:` is judged against the state when it is handled. Write one line each in a comment on this ticket on why that is harmless.

## Not in scope

- The join link (`/start join_<entryId>`) and the desk QR: [Join link at the registration desk](46-join-link-at-the-desk.md).
- Photos on Is this you? and Joined: [Target photos](47-target-photos-and-kill-split.md).
- Inherited Target wording on a Remove: unchanged here; [Target photos](47-target-photos-and-kill-split.md) rewords it.

## Spec sections

In [spec.md](../spec.md):
- Domain model: Namelist, player and Roster
- Ring rules: Remove (release, Ask again)
- Join flow: intro; Name search; Joined confirmation; Wrong links; Ask again; Editing a name or retaking a photo; Removed players and coming back
- Commands and buttons: Player states; What the bot offers (`/start`, typed text, join buttons)
- Message catalogue: Joining and the Roster (all but Bad join link)
- Admin panel: Control availability (Ask again, Remove, Dismiss flag); Namelist and Roster management; HQ desk: search and player rows
- Architecture: Proposed data model (`players`, `namelist`, the claim transaction)
- Telegram platform constraints: Callback data; Queued updates

## Acceptance

- [x] Unit test: "jo" gets Too many matches and flags nothing; "jo" still matches an entry named exactly "Jo".
- [x] Unit test, match rule: "john", "John D" and "doe" match "John Doe"; "ohn" and "Doe John" do not; extra spaces in the typed text are ignored.
- [x] Unit test, search answer: one, two, eight, nine, only-claimed and no matches give the right reply; claimed entries are never offered.
- [x] Unit test, claim decision: unclaimed entry and new account → claimed with `joinRound`'s reply; entry claimed by another → Already claimed and one flag; account on the Roster → Already on the Roster with its name; unknown entry → Bad entry.
- [x] Bot test (stand-ins, stubbed API): type a name → Is this you? → No → Said no; type again → Yes → Joined with [Show my code]; the account is on the Roster.
- [x] Bot test: several matches → Which one is you? with one `pick:` button each; a button → Is this you?.
- [x] Bot test: a join button from an account on the Roster → Already on the Roster.
- [x] Engine test: Remove and Ask again write `entryId: null`, `onRoster: false` and the entry's `claimedBy: null`; Ask again sends the Ask again message, Remove the Removed message; an In-ring player's Hitman inherits as before.
- [x] Route test: Edit name on a claimed entry updates the player's name copy; Dismiss flag removes that one flag; the rename route is gone.
- [ ] Emulator tests written (skip without `FIRESTORE_EMULATOR_HOST`): two accounts claiming one entry at once leave one claim and one flag; one account claiming two entries at once claims one. Unticked until run.
- [x] `grep` finds no `submitName`, `startJoin`, `joinState`, `awaitingName`, `nameTaken` or `checkName` in `src/` or `web/`.
- [x] Manual, Chrome against the app with stand-ins: the Namelist shows the claiming account and a flag; Dismiss clears it; Ask again needs a confirm tap and the entry shows not joined after it.
- [ ] Manual on localhost with real Telegram is the human's (checklist section 2, ticket 41).

## Open questions

- **Player identity is the Telegram account** (spec Open questions, Namelist and photos 2): confirmed by the user on 2026-12-08, build as the spec says.
- **Ask again is a Remove** (Namelist and photos 3): confirmed by the user on 2026-12-08, build as the spec says.
- **Name search rule** (Namelist and photos 4): does not block; build the spec's default.
- **Already claimed is flagged, not resolved** (Namelist and photos 6): does not block; build the spec's default. Note: a short search (one letter) whose matches are all claimed flags every one of them. Built as the spec says; raise it with the user if it floods the panel in rehearsal.
- **New join wording** (Namelist and photos 8): does not block; carry the "(draft)" lines as written.
- **`/start` and text from a Roster player** (Telegram bot 7): does not block; keep the default (no reply).
- **A removed player who rejoins mid-Round keeps their Kills** (Admin 16): does not block; `joinRound` already keeps them.

## Comments

2026-12-08: Built.

- **Claim**: `src/store/players.ts` has `Player` (`chatId, entryId, name, telegramName, username, onRoster, joinedAt`), `Account` (`userId, chatId, telegramName, username`), the pure `decideClaim(userId, entry, player, round, participant)` → `badEntry` / `onRoster {name}` / `alreadyClaimed` / `joined {reply, participant?}`, and `playerStore(db)` with `claim(account, entryId)` (one transaction: reads the entry, `players/{userId}`, `config/current`, the Round and the participant; writes `claimedBy`, the player document and any participant, or appends a flag with `FieldValue.arrayUnion`) and `flag(account, entryIds)` (one batch: a flag on each claimed match of a search). Ticket 46's join link can call `players.claim` and send Bad join link for `badEntry`.
- **Search**: `searchNamelist(typed, entries)` in `src/store/namelist.ts` → `one {id}` / `several {ids}` (name order) / `tooMany` / `claimed {ids}` / `none`. Under 3 characters, only an entry whose whole name it is matches (so "jo" finds only "Jo"). Any other short text is `tooMany`. That is my reading of "unless it is an entry's whole name".
- **Bot**: `createBot(token, players, rounds, cache)`. Whether an account is on the Roster comes from the live cache; `claim` re-checks it in its transaction. Is this you? is text only, with `yes:<id>` and `no` buttons, sent by `askIsThisYou` in `src/bot/bot.ts`. Ticket 47 adds the photo there and to Joined. The callback pattern `/^(?:(pick|yes):([\w-]+)|no)$/` keeps the entry ID a safe document path.
- **Remove and Ask again**: `removePlayer(game, playerId, now, asked = false)` writes `players: {onRoster: false, entryId: null}` and `namelist: {[entryId]: {claimedBy: null}}` (`Outcome.namelist`, merged by `runCommand`). `Game.roster` entries carry an optional `entryId`.
- **Routes**: `POST /api/admin/players/:id/ask-again` runs through `runCommand` (409 when not on the Roster). Added `POST /api/admin/namelist/:id/flags/dismiss` with `{at}` (400 without a number, 404 for an unknown entry). Deleted `POST /api/admin/players/:id/rename`. Edit name also writes `players/{claimedBy}.name` in its transaction. `createApp` no longer takes `players` or `send`.
- **State and cache**: `/api/admin/state` namelist rows are `{id, name, photoAt, account: {telegramName, username} | null, flags}`. Roster rows add `entryId, photoAt, telegramName, username`. `LiveState` gains `players`.
- **Controls table**: `Rename` became `Edit name`, and Ask again now has a confirm tap (spec, Control availability).
- **Deleted**: `startJoin`, `submitName`, `decideName`, `checkName`, `rename`, `askAgain`, `NameCheck`/`NameDecision` and `nameKey`/`joinState` on `Player` from `players.ts`. Also `nameTaken` and `nameAcceptedAfterAskAgain`, the typed-name bot handlers, the `awaitingName` check in `code.ts`, the Rename route and the HQ desk's Rename and direct-send Ask again, plus their tests. `joinState` is gone from the emulator test fixtures.
- **Old updates**: a replayed search only re-runs a read of the cache and, at worst, adds one more claim flag, which a GM dismisses. A replayed `yes:` runs the claim transaction against the state when it is handled: it joins if the entry and account are still free, and otherwise gets Already claimed (and a flag) or Already on the Roster. It can never make a second claim.
- **Unverified**: none of the Firestore code has run: `playerStore.claim` and `flag`, `namelistStore.editName` (the player write) and `dismissFlag`, `runCommand`'s namelist write, and the `players` field in `liveCache`. Two emulator tests in `src/store/players.test.ts` are written and skip without `FIRESTORE_EMULATOR_HOST`, so that box is unticked. The manual check ran in Chrome against `createApp` on in-memory stand-ins: the claiming account and flag showed, Dismiss cleared the flag, Ask again asked for a confirm, the entry showed not joined afterwards, and the Not joined filter filtered. Real Telegram is the human's (ticket 41).
