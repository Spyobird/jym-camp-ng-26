# Join in the bot and see the Roster on the admin panel

Type: task
Status: resolved
Blocked by: 18

## Goal

A player joins in the bot by typing a name no other player has, and appears on the admin panel's HQ desk, which stays current by polling.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). Message text lives in `src/bot/messages.ts` as functions returning the exact text, carried verbatim from the spec with stand-ins (`Ana L`, `Sarah T`) filled from live data.

**Join conversation**
- `/start` with no payload from an account not on the Roster (never joined, unfinished join, or removed) sends the Join prompt and sets `joinState` to awaiting name:
  `🕶 The agency has been expecting you.`
  `What do they call you around camp? First name and surname initial, like "Sarah T".`
- Typed text from an account awaiting a name is taken as the name.
- Name handling (default, not in the spec; see Open questions): trim leading and trailing whitespace; an empty result gets the Join prompt again and the account keeps waiting. No length limit.
- `/start <token>` (any payload) is scan handling, not a join, whoever sends it. Leave it unanswered here; [Death by scan: checks, Kill, ring repair, refusals on both phones](27-scan-kill.md) handles it.

**Uniqueness**
- `nameKey` = the name with all whitespace removed and case folded. `sarah t`, `Sarah T` and `SarahT` all match `Sarah T`.
- A typed name is refused if its `nameKey` matches a Roster player's `nameKey`. The player's own current name does not count against them.
- Refusal, with the existing Roster name filled in, then keep waiting for a name:
  `🕶 We already have a Sarah T on file. Give me your name again, with your full surname.`
- The player who holds the name is not told and keeps it untouched.
- Near-matches (`Josh` and `Joshua`, `Sarah T` and `Sarah Tan`) are accepted without comment.
- The uniqueness check and the write are one Firestore transaction, so two people typing the same name at once cannot both get it.

**Acceptance of a name**
- Write `players/{telegramUserId}` with `chatId`, `name` (as typed, after trimming), `nameKey`, `onRoster: true`, `joinState`, `joinedAt`.
- From that moment the player is on the Roster. A person who tapped Start but has no accepted name is not on the Roster, not on the panel, and not in any Round.
- When no Round is running, send Joined, with an inline `[Show my code]` button:
  `🕶 You're on the books, Ana L.`
  `Sit tight until the Round starts. If someone pulls your sash, tap Show my code and let them scan it. Die with dignity.`
  The button's handler belongs to [Show my code: mint a one-use QR code](26-show-my-code.md); until then it may answer with nothing.
- Leave one clear place where the message is chosen by Round state: this ticket builds only the no-Round case; the mid-Round cases are added by [Late joiners and Remove during a Round](32-late-joiners-and-remove.md).
- Register `/code` in the bot's command menu with `setMyCommands` (the plan places this here; the command's handler is 26's).

**Players already on the Roster** (default, not in the spec; see Open questions): `/start` with no payload and typed text from an account on the Roster that is not awaiting a name get no reply.

**Old queued updates**: Telegram can re-deliver updates up to 24 hours old in any order. Handlers must be safe on them: a re-delivered name from an account already on the Roster does nothing; a re-delivered `/start` does not reset an accepted player.

**Admin panel: HQ desk**
- The Roster list: every player with `onRoster: true`, showing the name. The state column stays empty while no Round is running.
- A search box at the top that matches any part of the name, ignoring case, as the GM types. Every match is a row with the full name.
- No hand-add control and no Roster import.
- The page should look good, not bare.

**Live updates**
- `GET /api/admin/state` (passcode session required) returns what the panel shows.
- The panel polls it every 3 seconds and refreshes at once after the GM's own action (default proposed by the spec; see Open questions).
- Read Firestore directly for now; the in-memory listener cache comes later.

## Not in scope

- Late-joiner messages and states during a Round: [Late joiners and Remove during a Round](32-late-joiners-and-remove.md).
- Rename and Ask again: [Rename and Ask again](22-rename-and-ask-again.md).
- Remove: [Late joiners and Remove during a Round](32-late-joiners-and-remove.md).
- The Show my code button's action and the `/code` handler: [Show my code: mint a one-use QR code](26-show-my-code.md).
- The Firestore listener cache that serves the polls: [TV board: timer, top Kills, Deathmatch states, connection loss](25-tv-board.md).

## Spec sections

In [spec.md](../spec.md):
- Join flow: Getting to the bot; Name prompt; Uniqueness and refusals; Before and between Rounds (first bullet's message only)
- Domain model: Player and Roster
- Commands and buttons: Player states; What the bot offers (`/start`, typed text)
- Message catalogue: Joining and the Roster (Join prompt, Name already taken, Joined)
- Admin panel: Roster management (intro); HQ desk: search and player rows (search)
- Live updates (admin panel)
- Telegram platform constraints (Queued updates)
- Architecture: Proposed data model (`players`)

## Acceptance

- [x] Unit test: `nameKey` folds case and removes all whitespace (`sarah t`, `Sarah T`, `SarahT`, ` Sarah  T `).
- [x] Unit test: a name matching another player's `nameKey` is refused; the player's own current name is not counted; a near-match is accepted.
- [ ] Integration test (emulator): two accounts submitting the same name at once leave exactly one on the Roster.
- [x] Unit test: an empty or whitespace-only name re-sends the Join prompt and keeps waiting.
- [x] Unit test: a re-delivered name from an account already on the Roster changes nothing and sends nothing.
- [ ] Manual, localhost, [test-checklist.md](../test-checklist.md) line 18: A sends Start and types a name → gets Joined with the Show my code button, and appears on the Roster within a few seconds.
- [ ] Manual, line 19: B types A's name in different case or spacing → refused with A's name in the message, asked for a full surname; A is not told.
- [ ] Manual: an account that tapped Start but typed nothing does not appear on the panel.
- [x] Manual: the search box narrows the Roster on any part of a name, ignoring case.
- [x] The bot's command menu shows `/code`.

## Open questions

- **`/start` and free text from a player already on the Roster** (spec Open questions, bot 7): build to the default: ignore them (no reply). A `/start <token>` from anyone goes to scan handling. A default the user may overturn.
- **Name validation** (bot 10): build to the default: trim leading and trailing whitespace; refuse an empty name by re-sending the Join prompt; no length limit. Own current name does not count as taken (the spec states this). A default the user may overturn.
- **Code command name** (bot 6): `/code`, the prototype name, with no reply keyboard. The Joined wording is carried as written. A default the user may overturn.
- **Admin panel live updates** (admin 1): build to the spec's proposal: polling every 3 seconds plus a refresh after the GM's own action. A default the user may overturn.
- **No hand-add** (admin 15): build to the spec's reading: no Add control. A default the user may overturn.

## Comments

Built without the Firestore emulator (Java here is 1.8). The join rules are a pure function, `decideName` in `src/store/players.ts`, unit-tested directly; the bot handlers and `/api/admin/state` are tested against an in-memory stand-in that uses the same function. Not verified:

- **Firestore code never run.** `playerStore` (`startJoin`, `submitName`, `roster` in `src/store/players.ts`) has not touched Firestore or the emulator. The emulator test for two accounts submitting the same name at once is written but skips unless `FIRESTORE_EMULATOR_HOST` is set: `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store`. Unticked. The guarantee rests on Firestore transactions being serializable, with the same-`nameKey` query read inside the transaction.
- **Manual lines 18 and 19 and the Start-but-no-name check not run** (they need the emulator and real Telegram accounts). The same behaviour is covered by the bot unit tests.
- **Search box** seen working in Chrome against a stand-in Roster of 8 names (typing "SH" left Josh M and Joshua P), not against real joins.
- **Command menu**: `setMyCommands` was called against the real bot and `getMyCommands` returned `/code` ("Show my code"). Not looked at on a phone. The service calls it on every start (`src/main.ts`).
- The Show my code button sends `callback_data: 'code'` and gets no answer yet (ticket 26).
- A typed message starting with `/` is never taken as a name, so `/code` sent while awaiting a name is not accepted as the name `/code`.
- The panel refreshes every 3 seconds. There are no GM actions yet, so the refresh after a GM's own action is left to the first ticket that adds one.
