# Set up and start a Deathmatch Round: Rotation zero and first Targets

Type: task
Status: resolved
Blocked by: 19, 20, 21

## Goal

A GM sets up and starts a Deathmatch Round on the admin panel; Rotation zero fires at once and every player gets the Round start message with their first Target. This ticket also builds `runCommand` and the send queue that every later action uses.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md).

**`runCommand`** (`src/store/`)
- One Firestore transaction that reads the current Round, its participants and whatever else the command needs, calls a pure engine function, and gets back either:
  - a **refusal**: a reason plus the current state, shown to the GM (or the player); nothing is written; or
  - **writes plus outbound messages**: it commits the writes, then hands the messages to the send queue (messages only after a successful commit).
- Every state-changing action goes through it: panel controls, bot input, Rotation ticks. The guard is re-checked inside the transaction, so first write wins and a second GM's stale press is refused with the current state shown rather than applied twice.
- Availability is re-checked here with `availableControls` from [Rotation clock, phase transitions and control availability (pure)](20-round-clock-and-phase-rules.md); the panel shows only available controls.

**Documents** (spec, Proposed data model; field names fixed for all tickets)
- `rounds/{id}`: `mode`, `settings` (`timeLimitMinutes`), `state`, `startedAt`, `endsAt`, `anchorAt`, `anchorRotation`, `currentRotation`, `ring`.
- `rounds/{id}/participants/{telegramUserId}`: `state` (`alive`, `dead`, `waiting`, `removed`), `kills`, `recentHitmen`, `targetSentRotation`. A participant is In ring exactly when their id is in `round.ring`. A Roster player with no participant doc in the current Round is Not in this Round.
- `config/current`: `currentRoundId`, and `lastSettings` per mode.

**Round setup area** (shown in place of the Round controls when the state is No Round)
- Mode choice: Deathmatch or Battle Royale. The Battle Royale fields and start belong to [Battle Royale Round: setup, NPCs, living count, last one standing](35-battle-royale-round.md): until then, hide the option or refuse a Battle Royale Start.
- Deathmatch field: time limit, prefilled from `lastSettings` for Deathmatch. Before the first Deathmatch Round it starts empty; it must be a whole number of minutes above zero (default, not in the spec).
- Rotation length is not a field (fixed at 5 minutes).

**Start Round**
- One button, with a confirm step showing the mode and the Roster count (players on the Roster).
- Refused while a Round is running (Wrap-up included) and when the Roster has fewer than two players. The refusal says why.
- On confirm, in one `runCommand`:
  - a participant per Roster player, `alive`, zero Kills;
  - a random ring of all of them (ring engine `reshuffle` with no previous Targets);
  - `startedAt = now`, `endsAt = now + time limit`, `anchorAt = now`, `anchorRotation = 0`, `currentRotation = 0`, state In play;
  - `recentHitmen` recorded for Rotation 0 (ring engine `updateRecentHitmen`);
  - `config/current.currentRoundId` set and `lastSettings` for Deathmatch saved.
- No scheduled start and no countdown: Rotation zero fires on confirm.
- Every Round starts fresh: Kills at zero, a fresh ring. Only the Roster carries over.
- Round start message to everyone (every Roster player), each with their own Target, the time limit filled in, the Target name last:
  `🎯 Deathmatch is live. 45 minutes, most Kills wins. Expect a new Target every 5 minutes.`
  `Your Target: Ben K`

**Send queue** (`src/bot/sendQueue.ts`)
- One in-process queue, paced within Telegram's limits so a whole-Roster burst (up to 50 messages) arrives within a few seconds. Pacing constant default about 25 messages per second overall (default, not in the spec).
- On a 429, wait the `retry_after` Telegram gives, then retry.
- When a Target-carrying message is delivered, record the participant's `targetSentRotation` as that message's Rotation. Queue items therefore carry the player, the Round, and the Rotation of any Target they carry.

**Message rules** for this and every later ticket (spec, Voice rules): one emoji leads each message; a Target's name is never on line 1; a Target is a name only. Message text lives in `src/bot/messages.ts` as functions returning the exact text, with stand-ins filled from live data.

**Round bar** (always at the top of the panel)
- Mode, state, current Rotation number, time to the next Rotation (from `clock.ts`: countdown to `tickTime(currentRotation + 1)`, or "clock stopped" when the clock is not running), and in Deathmatch the time left in the Round (to `endsAt`).
- Holds the Round controls available in the current state.

**HQ desk rows** show each player's state in the Round, using the spec's labels (alive for now; later tickets add the others).

## Not in scope

- Later Rotation ticks: [Rotation driver: ticks every five minutes with new Targets](24-rotation-driver.md).
- The TV board: [TV board: timer, top Kills, Deathmatch states, connection loss](25-tv-board.md).
- Battle Royale setup and its Round start message: [Battle Royale Round: setup, NPCs, living count, last one standing](35-battle-royale-round.md).
- Retrying failed sends beyond `retry_after`, blocked users and Target re-sends: [Target re-send after a restart or failed send](39-target-resend-after-restart.md).
- End Round now and Confirm result: [Wrap-up (time limit, End Round now) and Confirm result for Deathmatch](30-wrap-up-and-confirm.md).

## Spec sections

In [spec.md](../spec.md):
- Domain model: Round; Player state within a Round (Start row)
- Round lifecycle and the Rotation clock: Setup and Start; Between Rounds
- Deathmatch rules (Setup)
- Message catalogue: Voice rules; Round start and Targets (Round start, Deathmatch); Delivery rules (first and fourth bullets)
- Admin panel: Screen layout (Round bar, Round setup); Round setup; Start Round; Several GMs at once
- Architecture: Message sending (first bullet); Proposed data model
- Telegram platform constraints (Bursts)

## Acceptance

- [x] Unit test of the pure Start function: every Roster player becomes an `alive` participant with zero Kills; the ring holds every one of them; nobody is their own Target; anchors and `endsAt` are as above.
- [x] Unit test: Start refused with fewer than two Roster players, and while a Round is running (including Wrap-up), each with its reason.
- [ ] Integration test (emulator): two GMs pressing Start at once start exactly one Round; the second is refused with the current state.
- [x] Unit test: the Round start message has the time limit filled in and the Target name only on the last line, after "Your Target:".
- [x] Unit test: the send queue waits `retry_after` on a 429 and records `targetSentRotation = 0` on a delivered Round start message.
- [x] Manual: the setup form is prefilled with the last Deathmatch time limit on a second Round.
- [ ] Manual, localhost, [test-checklist.md](../test-checklist.md) line 27 (bot half): start a Deathmatch with A, B and C → each player gets one Target, never themselves. (The board half of the line is the TV board ticket's.)
- [x] Manual: the Round bar shows mode, In play, Rotation 0, a countdown to the next Rotation and the Deathmatch time left.

## Open questions

- **First write wins beyond deaths** (spec Open questions, admin 11): build to the spec's reading: every control re-checks its state; stale presses are refused with the current state shown. This lives in `runCommand`. A default the user may overturn.
- **Telegram rate limits** (bot 20): build a pacing constant (default about 25 messages per second overall) and honour `retry_after` on a 429. Blocked users are the Target re-send ticket's. A default the user may overturn.

## Comments

Built without the Firestore emulator (Java here is 1.8). Pure Start is `startDeathmatch` in `src/engine/round.ts`; `runCommand` is in `src/store/rounds.ts`; the queue is `src/bot/sendQueue.ts`.

Not verified:
- **Firestore code never run**: `roundStore` (`runCommand`, `current`) and `recordTargetSent` in `src/store/rounds.ts`. The two-GMs emulator test is written and skips without the emulator: `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store`. Unticked. First write wins rests on the Firestore transaction reading `config/current` and the Round before writing.
- **Manual line 27 (bot half) not run against Telegram.** The route test and the pure test check one Target each, never themselves. Seen in Chrome against an in-memory stand-in (no Firestore, no Telegram): the confirm step ("Start a Deathmatch Round of 45 minutes with 3 players on the Roster?"), the Round bar (Deathmatch, In play, Rotation 0, Next Rotation 5:01 and Time left 45:01 just after Start, counting down), every HQ row "alive", three Round start messages with Rotation 0, and the time limit prefilled with 45 after that Round was set to Ended. Those two manual boxes are ticked on that stand-in check.
- The queue writes `targetSentRotation` with a plain `update` after Telegram accepts the message; the unit test checks the callback gets Rotation 0, not the Firestore write.

Decisions for later tickets:
- **`runCommand(command)`**: `command` is a pure `(game: Game) => Outcome`. `Game` = `{ config?, round?, participants, roster: {id, name, chatId}[] }`, read in the transaction (current Round may be Ended). `Outcome` = `{ refusal }` (nothing written) or `{ roundId, round?, participants?, config?, messages }`; writes are `set(..., { merge: true })` (maps deep-merge, arrays replace; never put `undefined` in a write). Messages go to the queue only after the commit. Each command does its own guard (Start uses `availableControls`) inside the transaction; `runCommand` does not check availability itself, because some controls (Undo Returned) need per-player facts.
- **Refusals** reach the panel as HTTP 409 `{ error }`, the same shape ticket 22 uses; the panel reloads state after every action, so the current state is shown.
- **Send queue**: `createSendQueue(api, recordTargetSent).send(messages: Outbound[])`; `Outbound` = `{ playerId, roundId, chatId, text, targetRotation? }`. Paced at 25 messages a second, FIFO; a 429 waits `retry_after` and holds the whole queue. Other failures are logged and dropped (ticket 39).
- Times are stored as epoch-millisecond numbers, not Firestore Timestamps, so the engine stays pure. The new Round id is the Start time as an ISO string.
- `/api/admin/state` now returns `{ roster (with state while a Round is running), round?, controls, lastSettings }`; `round.nextRotationAt` is null when the clock is stopped.
- Rename and Ask again (ticket 22) still write and send outside `runCommand` and the queue.
- The countdown uses the laptop's clock; a laptop with a wrong clock shows it off by as much.
