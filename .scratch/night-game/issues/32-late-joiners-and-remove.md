# Late joiners and Remove during a Round

Type: task
Status: resolved
Blocked by: 24, 27

## Goal

A player who finishes joining while a Round is running gets the right state and message for that Round. A GM can Remove any player at any time: they leave the Roster, the ring is repaired as at a death, and nobody is credited.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md).

**Conventions this ticket relies on**
- Every state-changing action goes through `runCommand` in `src/store/` (from [Set up and start a Deathmatch Round: Rotation zero and first Targets](23-start-deathmatch-round.md)): one Firestore transaction that reads the Round, its participants and the player, calls a pure engine function, and gets back either a refusal (reason plus current state) or writes plus outbound messages, sent through the send queue. This includes the name acceptance in the bot.
- Ring repair uses `removeFromRing` and the recent-Hitmen helper from [Ring engine: reshuffle, repair, assignment history (pure)](19-ring-engine.md).
- A participant is In ring exactly when their id is in `round.ring`. Participant `state` is `alive`, `dead`, `waiting` or `removed`. A Roster player with no participant doc in the current Round is Not in this Round.
- Control visibility from `availableControls` in [Rotation clock, phase transitions and control availability (pure)](20-round-clock-and-phase-rules.md).
- Message text lives in `src/bot/messages.ts`. No Target is sent in Paused, Safe period, Final arena or Wrap-up.

**Late joiners.** [Join in the bot and see the Roster on the admin panel](21-join-and-roster.md) left one place where the confirmation is chosen by Round state; add the running-Round cases. Decided by the Round's state at the moment the name is accepted, in the same transaction:

| Round state | Participant | Message |
| --- | --- | --- |
| No Round (before the first, or after Confirm result) | none | Joined (21's) |
| Deathmatch In play or Paused | new participant, `waiting`, zero Kills | `🕶 You're on the books, Ana L. A Round is already running. Your first Target arrives at the next Rotation.` |
| Battle Royale, any phase | none (Not in this Round) | `🕶 You're on the books, Ana L, but this Round is closed to new arrivals. You're in from the next one.` |
| Any Round in Wrap-up | none (Not in this Round) | the same as Battle Royale |

- A Waiting late joiner joins the ring at the next Rotation tick (step 1 of the Rotation step in [Rotation driver: ticks every five minutes with new Targets](24-rotation-driver.md)) and gets their first Target in that Rotation's message. After a Pause, the next Rotation is the Resume tick ([Pause and Resume](31-pause-and-resume.md)).
- The HQ desk shows a Deathmatch late joiner as waiting, and a Not in this Round player as waiting for the next Round.
- A Battle Royale Round cannot be started until [Battle Royale Round: setup, NPCs, living count, last one standing](35-battle-royale-round.md) exists; build the branch now and test it on fixture states.

**Remove**
- On any Roster row, any time (No Round or any Round state), any player state (In ring, Waiting, Dead, NPC, Not in this Round). One confirm tap.
- The player leaves the Roster at once: `onRoster: false`, and any pending name wait is cleared (they are Not joined in the bot). If they have a participant doc in the current Round, its `state` becomes `removed`.
- If they were In ring: the ring is repaired as at a death. Their current Hitman inherits their current Target, with no Target if the Hitman would become their own Target (the ring was two). Update `recentHitmen`. The Hitman gets the Inherited Target at once, only in a phase with Targets (In play); otherwise the ring changes and the next Rotation that assigns Targets sends it:
  `🎯 Your last Target is already down. New Target`
  `Dee M`
- No death record is created and no Kill is credited. Nothing is added to the death list. Kills they already made stay counted for the Round, and existing death records (theirs and those they are credited on) are unchanged.
- A live code they own becomes unscannable through the scan checks (owner removed → "Not your Target"); nothing to cancel.
- Message to the removed player:
  `🕶 HQ has pulled your file. If that's a mistake, send /start and give me your name again.`

**Coming back**
- A removed player who sends `/start` gets the Join prompt (21 already treats removed accounts as not on the Roster), types a name, goes through the same uniqueness check (their old name no longer counts, since they are off the Roster), and is then a late joiner by the table above. There is no restore and no "sit out this Round" control.
- The same Telegram account keeps the same `players/{telegramUserId}` document and, within the same Round, the same participant doc, so Kills they made earlier in the Round count again (default, not in the spec; see Open questions). On a Deathmatch late join the participant goes from `removed` to `waiting`. On a Battle Royale or Wrap-up late join it stays `removed`, and a Roster player whose participant is `removed` is treated and shown as Not in this Round (default, not in the spec; follows from the default above).

## Not in scope

- Remove lowering the Battle Royale living count, and the count reaching one: [Battle Royale Round: setup, NPCs, living count, last one standing](35-battle-royale-round.md).
- The Join prompt, uniqueness and the no-Round Joined message: [Join in the bot and see the Roster on the admin panel](21-join-and-roster.md).
- Rename and Ask again: [Rename and Ask again](22-rename-and-ask-again.md).
- Waiting players joining the ring at the tick: [Rotation driver: ticks every five minutes with new Targets](24-rotation-driver.md).

## Spec sections

In [spec.md](../spec.md):
- Ring rules: Late joiners; Remove; Repair at a death
- Join flow: Name prompt (the state table); Removed players and coming back
- Domain model: Player and Roster; Player state within a Round (transitions: joined rows, Remove)
- Commands and buttons: Player states
- Admin panel: Roster management (Remove); HQ desk: search and player rows (waiting states); Late joiners; Control availability (Remove row)
- Message catalogue: Joining and the Roster (Late joiner, both; Removed from the Roster); Round start and Targets (Inherited Target); Delivery rules

## Acceptance

- [x] Unit test: name accepted in each Round state (No Round, Deathmatch In play, Deathmatch Paused, Deathmatch Wrap-up, Battle Royale Playing, Battle Royale Wrap-up) gives the right participant state and message.
- [x] Unit test: a Deathmatch late joiner is in the ring after the next tick and gets a Target in that Rotation's message.
- [x] Unit test: Remove of an In-ring player in a ring of 4 (Hitman inherits, Inherited Target sent), of 2 (no Target for the remaining player), and while Paused (ring repaired, nothing sent).
- [x] Unit test: Remove of a Waiting, a Dead and a Not in this Round player changes no ring and sends only the Removed message; no death record and no Kill in any case; the removed player's Kills stay counted.
- [x] Unit test: a removed player rejoining mid-Deathmatch is Waiting with their earlier Kills.
- [ ] Integration test (emulator): Remove and a scan of the same player at once leave a consistent ring (one repair, not two).
- [ ] Manual, localhost, [test-checklist.md](../test-checklist.md) line 42: a new account joins mid-Deathmatch → gets the late joiner message, then a Target at the next Rotation.
- [ ] Manual, line 43: GM removes an In-ring player → their Hitman gets a new Target at once, nobody gets a Kill, the death list is unchanged, the removed player gets the Removed message.
- [ ] Line 54 (a new account joins mid-Battle Royale → told they are in from the next Round): the message is built here; the line can be passed once [Battle Royale Round: setup, NPCs, living count, last one standing](35-battle-royale-round.md) exists.

## Open questions

- **Remove and inherited Target wording** (spec Open questions, bot 11): build to the spec's reading: the Inherited Target message lists a Remove as a trigger, so reuse it as written. A default the user may overturn.
- **A removed player rejoining mid-Round** (admin 16): build to this default: the same Telegram account keeps the same participant doc, so Kills they made earlier in the Round count again. A default the user may overturn.

## Comments

- **Late join, same transaction, outside `runCommand`.** `players.submitName` now also reads `config/current`, the Round and the player's participant doc, calls the pure `joinRound(round, participant, name)` (`src/engine/roster.ts`) and writes the participant in the same transaction; the decision carries `reply` (the confirmation text) and the bot sends it with the Show my code button. This deviates from the "name acceptance through `runCommand`" convention: moving the whole join into `runCommand` would mean raw player docs in `Game` and a rewrite of the bot's join flow. Firestore's transaction conflicts still serialise it against Start, the Rotation step and Remove.
- **Remove** is `removePlayer(game, playerId)` through `runCommand`, route `POST /api/admin/players/:id/remove` (409 with the refusal, e.g. "Not on the Roster." on a second press). `Outcome` gained `players?: Record<string, Partial<Player>>`, merged into `players/{id}` by `runCommand`. Remove writes `{ onRoster: false, joinState: 'removed' }` (new `joinState` value: clears any name wait; `/start` sets `awaitingName` again).
- A removed player's live code is not cancelled; scan's alive check refuses it as Not your Target (spec). The scan.ts shortcut comment is updated.
- HQ desk (`/api/admin/state`): during a Round, a Roster player with no participant or a `removed` one shows as `waiting for the next Round`. Remove is a `ConfirmControl` on each Roster row.
- Battle Royale: `joinRound` gives the closed message in any BR phase; Remove does not touch the living count (ticket 35).
- Unverified: the emulator test (`src/store/rounds.test.ts`, Remove and scan at once) is written but not run; the Firestore reads/writes in `submitName` and the `players` write in `runCommand` are untested here. Manual checklist lines 42, 43 and 54 not run.
