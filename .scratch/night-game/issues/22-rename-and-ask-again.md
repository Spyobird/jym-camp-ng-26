# Rename and Ask again

Type: task
Status: resolved
Blocked by: 21

## Goal

GMs fix names from the HQ desk: Rename, refused when the name is taken, and Ask again, which makes the bot ask the player for their name again.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). Message text lives in `src/bot/messages.ts`, verbatim from the spec. Both controls are state-changing panel actions, so once [Set up and start a Deathmatch Round: Rotation zero and first Targets](23-start-deathmatch-round.md) has built `runCommand` they go through it: one Firestore transaction that re-checks the state, then either a refusal (shown to the GM) or writes plus outbound messages. If this ticket is built first, use one transaction per action and move to `runCommand` when it exists.

Both controls are on every Roster row, in every Round state, including mid-Round, with no confirm tap.

**Rename**
- The GM types a new name. It is refused if its `nameKey` (all whitespace removed, case folded) matches another Roster player's `nameKey`; the refusal names the player who holds it. Renaming a player to their own name in a different case or spacing is allowed (their own name does not count against them).
- Apply the same trimming and empty-name refusal as joining (default from [Join in the bot and see the Roster on the admin panel](21-join-and-roster.md)).
- On success nobody is messaged: not the player, not their Hitman. Nothing in the ring changes.
- The new name appears in the next Target message that carries it, so a Hitman may hold the old name for up to one Rotation. Nothing to build for this beyond always reading the current name when composing a message.

**Ask again**
- Sets the player to awaiting a name (`joinState`) and sends:
  `🕶 HQ can't read your file. Give me your name again: first name and surname initial.`
- The player stays on the Roster under the old name meanwhile: the panel shows the old name, and they stay in any running Round unchanged. Keep `onRoster: true`; track the wait with `joinState` alone. (The spec's data model says `onRoster` is false after Ask again; the Join flow and Commands and buttons say the player stays on the Roster. This ticket follows the Join flow.)
- The player's next typed text is taken as the name, through the same uniqueness check, with their own current name not counted. A refusal sends "Name already taken" as in joining and keeps waiting.
- On acceptance update `name` and `nameKey`, clear the wait, and send (new Handler-voice line, default, not in the spec; flagged for the user to review):
  `🕶 Got it. You're on the books as Ana L.`
- Nobody else is messaged.
- A `/start` with no payload from a player awaiting a name after Ask again gets no reply (they are on the Roster; default from [Join in the bot and see the Roster on the admin panel](21-join-and-roster.md)). Their typed text is the name.

**Roster check**: the spec's advised check before a Round is done by GMs with these two controls. Nothing else to build.

## Not in scope

- Remove: [Late joiners and Remove during a Round](32-late-joiners-and-remove.md).
- The join conversation and `nameKey` rule themselves: [Join in the bot and see the Roster on the admin panel](21-join-and-roster.md).

## Spec sections

In [spec.md](../spec.md):
- Join flow: Uniqueness and refusals; Ask again
- Commands and buttons: Player states ("Awaiting name")
- Admin panel: Roster management (Rename, Ask again, Roster check)
- Message catalogue: Joining and the Roster (Ask again; Name accepted after Ask again; Rename)
- Operations on the night: Before each Round (Roster check)

## Acceptance

- [x] Unit or integration test: Rename to another player's name in different case and spacing is refused, and the refusal names the holder.
- [x] Test: Rename sends no message to anyone.
- [x] Test: Ask again, then the player retypes their same name → accepted, the confirmation is sent, nobody else is messaged.
- [x] Test: Ask again, then the player types another player's name → "Name already taken" and still waiting; the panel still shows the old name.
- [ ] Test: a player awaiting a name after Ask again stays on the Roster and, during a Round, keeps their Round state.
- [ ] Manual, localhost, [test-checklist.md](../test-checklist.md) line 20: GM presses Ask again on A → A gets the Ask again message and is asked for a name.
- [ ] Manual, line 21: GM renames B to A's name → refused, naming A.

## Open questions

- **Confirmation after an Ask again retype** (spec Open questions, bot 9): build the line above, `🕶 Got it. You're on the books as Ana L.`, new Handler voice. A default the user may overturn; flag it for review.
- **Name validation** (bot 10): same default as joining: trim, refuse empty, no length limit; own current name not counted. A default the user may overturn.

## Comments

Built before ticket 23's `runCommand` existed: one Firestore transaction per action (`rename`, `askAgain` in `src/store/players.ts`), with the Ask again message sent after the transaction through a `send` function passed into `createApp` (`bot.api.sendMessage` in `src/main.ts`). Move both onto `runCommand` once it lands. Routes: `POST /api/admin/players/:id/rename` (`{ name }`; 400 empty, 404 not on the Roster, 409 `"<holder> already has that name."`) and `POST /api/admin/players/:id/ask-again`. The uniqueness rule is now `checkName`, shared by joining, the Ask again retype and Rename. The panel refreshes right after each action and shows a refusal or confirmation line above the Roster.

Decisions not in the spec:
- An empty retype after Ask again re-sends the Ask again message (not the Join prompt, which greets a new player).
- A retype after Ask again keeps the original `joinedAt`.
- A Rename while the player is still awaiting a name after Ask again leaves them waiting; their next typed text still replaces the name.
- The "Got it" confirmation line is the ticket's default and still needs the user's review.

Not verified:
- **Firestore code never run.** `rename` and `askAgain` have not touched Firestore or the emulator. The rules are covered through `checkName`/`decideName` and the in-memory stand-ins.
- **Round state kept during Ask again** (5th box) is not tested: no Round state existed on this branch when this was built. Ask again and Rename write only `name`, `nameKey` and `joinState` on `players/{id}`, and Round state lives in `rounds/{roundId}`, so nothing should change. Add a test once ticket 23's round state exists. Staying on the Roster is tested.
- **Manual lines 20 and 21 not run** (they need the emulator and real Telegram accounts). The panel was checked in Chrome against the real app with an in-memory Roster: renaming Josh M to "ana  l" showed "Ana L already has that name.", renaming to Joshua M worked, and Ask again on Sarah T called `send` once with the Ask again text.

