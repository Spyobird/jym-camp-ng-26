# Target re-send after a restart or failed send

Type: task
Status: resolved
Blocked by: 24

## Goal

After a restart, a redeploy or a failed send, every player in the ring ends up with exactly one message carrying this Rotation's Target: nobody is missed, nobody gets it twice, and nobody is sent a stale Target. Every handler is safe to receive old updates that Telegram re-delivers.

## Scope

Vocabulary is in [GLOSSARY.md](../../../GLOSSARY.md); the rules are in [spec.md](../spec.md).

**Conventions this ticket relies on** (from the ticket plan):

- Messages go through the one in-process send queue, `src/bot/sendQueue.ts`, built in [Set up and start a Deathmatch Round](23-start-deathmatch-round.md). It paces sends within Telegram's limits and records `participant.targetSentRotation` when a Target message is delivered.
- `round.currentRotation` is the last Rotation applied. The Rotation driver ([Rotation driver](24-rotation-driver.md)) runs every second and once at boot, and collapses missed Rotations into one step.
- State changes go through `runCommand` in `src/store/`. Pure rules sit in `src/engine/` with vitest tests; anything with a transaction guard gets an integration test against the Firestore emulator.
- A participant is In ring exactly when their id is in `round.ring`.

**What counts as a delivered Target**: any message that hands a player their current Target sets `targetSentRotation` to the Rotation it belongs to: the Round start message, the Rotation message, the Resume message with a Target, Kill by scan with an inherited Target, and Inherited Target. Check each of these records it, since the re-send relies on it.

**Re-send** (spec, Message catalogue, Delivery rules; Architecture, Message sending):

- When: at boot, after the driver's boot run; and after a Target send fails.
- Who: every player in the ring who has a Target and whose `targetSentRotation` is below `currentRotation`, and who has no Target message for the current Rotation already waiting in the send queue (the boot run may have just queued it; without this check the player gets it twice).
- Only in a phase with Targets (Playing). Never in Paused, Safe period, Final arena, Wrap-up or Ended.
- What: the player's current Target, read at send time, as the Target on a Rotation message, `🎯 New Target` / `Dee M` (default, see Open questions).
- Drop any older unsent Target message from the queue: when a Target message for Rotation `k` is due to go out and the Round's `currentRotation` is above `k`, it is not sent. Send the current one instead if the player still has none for this Rotation.
- A player with no Target (a ring of one) gets nothing.

**Failed sends** (default, see Open questions):

- On a 429, wait `retry_after` and retry; this does not count against the retry limit.
- On other failures, a bounded number of retries with backoff, then give up until the next re-send trigger.
- A player who has blocked the bot (403) is not retried until the next Rotation.
- Failures never block the rest of the queue.

**Old updates** (spec, Telegram platform constraints, Queued updates): Telegram keeps undelivered updates up to 24 hours and re-delivers them with no documented order. Every handler must be safe to receive them.

- Scans are covered by the 30-second rule ([Death by scan](27-scan-kill.md)).
- Join and name updates are idempotent ([Join in the bot and see the Roster on the admin panel](21-join-and-roster.md)).
- Check the rest: `/start` with no payload, the Show my code button and `/code`, any other callback. For each, write down in a short comment on this ticket why an old copy is harmless. If one is not harmless, raise it with the user rather than adding a rule the spec does not have.

**Known limit to record, not fix**: if the process dies after Telegram accepted a Target message but before `targetSentRotation` was written, that player gets the Target twice after the restart. Note in the ticket whether the integration test can hit this window.

## Not in scope

- Collapsing missed Rotations into one step: [Rotation driver: ticks every five minutes with new Targets](24-rotation-driver.md).
- A Deathmatch time limit that passed while the service was down: [Wrap-up (time limit, End Round now) and Confirm result for Deathmatch](30-wrap-up-and-confirm.md).
- Deploying and the redeploy itself: [Deploy to Cloud Run with webhook, secrets and one always-on instance](40-cloud-run-deploy.md).
- A player command to see their Target again: not built (spec, Commands and buttons).
- Re-sending broadcasts that are not Targets (Pause, Wrap-up, Zone lines): the spec's re-send rule covers Targets only.

## Spec sections

In [spec.md](../spec.md):

- Message catalogue: Delivery rules (re-send after a restart or failed send; missed Rotations)
- Architecture: Message sending (second bullet); Proposed data model (`targetSentRotation`)
- Pause and outages: Restart
- Telegram platform constraints: Queued updates; Bursts
- Operations on the night: Deployment (redeploy mid-Round is safe); Service outage procedure, step 5
- Open questions: Telegram bot 20

## Acceptance

- [x] Unit test: re-send selection picks exactly the ring players with a Target, `targetSentRotation < currentRotation`, and nothing queued; nobody in a phase without Targets.
- [x] Unit test: a queued Target message for an older Rotation is dropped, and the player is sent the current one.
- [x] Unit test: a 429 waits `retry_after`; a 403 is not retried until the next Rotation; other failures stop after the retry limit.
- [ ] Integration test (Firestore emulator, Telegram stubbed): fire a Rotation, kill the process after some sends, restart; each living player has exactly one Target message for that Rotation, carrying their current Target.
- [ ] Integration test: restart after a missed Rotation; the collapsed step's Targets and the re-send together give each living player exactly one message.
- [x] Written note on this ticket covering each handler's behaviour on an old update.
- [ ] [test-checklist.md](../test-checklist.md) line 65 (with [Deploy to Cloud Run](40-cloud-run-deploy.md)): redeploy mid-Round; the next Rotation fires at its original time and no Target message is missed or doubled.

## Open questions

- **Bot 20, failed sends and blocked users** (default to build; the user may overturn it): 429 waits `retry_after`; other failures get bounded retries; a 403 player is not retried until the next Rotation.
- **Re-sent message wording** (default, not in the spec): the re-send uses the Target on a Rotation message (`🎯 New Target` / name) even when the lost message was a Round start or Resume message; Zone lines are not repeated.

## Comments

Built: pure selection `resendTargets(game, waiting)` in `src/engine/resend.ts`; the queue (`src/bot/sendQueue.ts`) gains retries, the drop of older Target messages and `resend()`; `targetsHeld` in `src/store/rounds.ts` (ticket 31's hook, read before each Target send) now also holds a message once the Round's `currentRotation` is above its Rotation; `startDriver(currentRound, rounds, afterBoot)` runs `queue.resend()` after the boot pass (`src/main.ts`). Tests: `src/engine/resend.test.ts`, `src/bot/sendQueue.test.ts`, `src/restart.test.ts`.

Every Target-carrying message sets `targetRotation`, so the queue records `targetSentRotation` for it: Round start (0), Rotation message (`due`), Kill by scan with inherited Target and Inherited Target (`currentRotation`), and Resume with a Target (ticket 31's `resume` reuses `rotationStep`'s messages).

How it works:
- `createSendQueue(api, recordTargetSent, targetsHeld, readGame)` returns `{ send, resend }`. `resend()` reads the Game and queues `resendTargets` for every ring player with a Target, `targetSentRotation < currentRotation`, and no Target for this Rotation queued, in flight or waiting to retry in this process. Re-sends run one at a time, so two never pick the same player.
- Triggers: after the driver's boot pass; after a Target message is held back by `targetsHeld` (an older one dropped: the current one goes instead, if the player still has none); after a Target send is given up.
- Failures (default, bot 20): a 429 waits `retry_after` and holds the queue, not counted as a retry. A 403 is not retried, and the player is left out of re-sends until the next Rotation. Other failures get 3 retries, 1, 2 and 4 s later, scheduled off the queue so the rest keeps going. After the last one, a re-send runs that leaves that player out; the next trigger includes them again. In an outage that fails every send, players who gave up keep being retried by each other's give-ups, a few seconds apart. Non-Target messages get the same retries, but no re-send.
- The process also remembers which Rotation's Target it delivered to each player, so a re-send whose Game read raced a delivery's `targetSentRotation` write does not send it twice.

Old updates (Telegram re-delivers up to 24 hours of them, in no documented order):
- `/start` with a payload: a scan; the 30-second rule (ticket 27) refuses an old one.
- `/start` with no payload: from a Roster player, nothing is written or sent. From someone not on the Roster, it sets them to awaiting a name and sends the Join prompt, the same as a /start now; for a player removed since, that is the way back anyway. Harmless.
- Typed names: idempotent (ticket 21).
- The Show my code button: `answerCallbackQuery` runs first; for a query older than Telegram's answer window it likely fails ("query is too old"), the handler stops and the error is logged, so nothing is minted (not verified against Telegram). If it is answered, it behaves as `/code` below.
- `/code`: an old copy mints a fresh code now, for the present Hitman, burning in 2 minutes, cancels any live code the player holds, and sends the QR; a player now dead, waiting or with no Round gets the refusal line. Mostly harmless (an unasked-for QR, or a refusal). **Raised with the user, not fixed:** a player whose sash was pulled during the outage and who sent `/code` then gets a fresh, scannable code after boot; a scan of it is a fresh scan, so it records a Kill for the present Hitman, while the spec says outage pulls go through HQ's paper log. Also, if an old `/code` is handled after a new tap, the code on screen is cancelled and a newer QR arrives.
- Any other callback: only `code` has a handler; others are ignored.

Not verified:
- **Firestore code never run** (no emulator): `targetsHeld` with the `currentRotation` check, `recordTargetSent`, `rounds.current()` as the re-send's read. The two integration tests are in `src/restart.test.ts` against an in-memory stand-in for the Round store with Telegram stubbed (two processes, one killed after two sends with the third in flight); they pass, but the emulator version is not written, so those two boxes stay unticked.
- Manual line 65 (redeploy) not run.
- Timing defaults (3 retries, 1/2/4 s) are guesses; bot 20 is still open.

Known limits:
- Accepted but not recorded: if the process dies after Telegram accepted a Target message but before `targetSentRotation` was written, that player gets it twice after the restart. The in-memory test could hit this window (make `recordTargetSent` hang); it is not tested, as it is a limit, not a rule. The same happens if the `targetSentRotation` write fails and a later process re-sends.
- Redeploy overlap: if the new revision boots while the old one is mid-burst, the new one's boot re-send sees players the old one has queued but not yet sent, and sends them too. The window is the burst (about 2 s for 50) landing on the redeploy.
- The re-send text is computed when it is queued, not at the moment it goes out; a Target change in between (a Kill) sends its own inherited-Target message after it, so the last message is current.
- If the boot pass fails (Firestore down at boot), the boot re-send most likely fails too and is logged; the next trigger is the next failed send.

Later review fixes (after the user's decision on the `/code` point raised above):
- **User decision:** a Show my code request more than 2 minutes old when the bot handles it gets no code and no reply, so an update replayed after an outage cannot mint a fresh scannable code. Built for `/code` (`ctx.msg.date`). Limit: Telegram's callback query carries no tap time (the attached message's date is when the bot sent that message), so an old button tap still mints; the `answerCallbackQuery` "query is too old" failure is logged, not used as a signal.
- An inherited Target that gives up after its retries no longer stays blocked by the earlier Rotation Target's delivery: the queue forgets that delivery and re-sends the player's current Target 10 s later (spaced, so an outage retries each player about every 17 s, never tight). That re-send treats the player as owed even if the Rotation Target's `targetSentRotation` record overwrote the death's owed marker (`r - 1`). Still open: that overwrite itself; after a restart in that window the player is not owed and waits for the next Rotation. A real fix needs a per-message marker on the record.
- A retry overtaken by a newer Target still sends its `textIfHeld` (Kill line, Zone lines), without a re-send.

Fix pass (send queue simplified, supersedes the retry/re-send bullets above): Target-carrying messages are no longer retried one by one. A Target send that fails (not a 4xx) marks the player in an in-memory `failed` set and arms one debounced timer; 10 s later (`RESEND_AFTER_MS`) a single `resend()` sends every failed player their current Target, read from the Game then, treating them as owed even if `targetSentRotation` says otherwise (so the inherited-Target overwrite case is covered while the process lives). A delivery clears the mark. An outage therefore retries every 10 s in one batch, never a storm. A failed Kill by scan with an inherited Target retries its Kill line alone (normal 3 retries); the re-send brings the Target. Removed: the re-send on a held (dropped) Target message (the later Rotation or the Resume queues the current one), the per-player give-up re-sends, the `delivered` sequence numbers and the overtaken check (no Target retry can arrive late now). `recordTargetSent` is no longer awaited in the drain loop (`done` covers the window). Non-Target messages keep 3 retries 1/2/4 s; 429 and the 10 s send timeout unchanged. Tests rewritten in `src/bot/sendQueue.test.ts` (one re-send for 50 fast failures; failed inherited Target re-sent once).
