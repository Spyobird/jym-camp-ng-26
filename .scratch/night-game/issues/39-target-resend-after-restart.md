# Target re-send after a restart or failed send

Type: task
Status: open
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

- [ ] Unit test: re-send selection picks exactly the ring players with a Target, `targetSentRotation < currentRotation`, and nothing queued; nobody in a phase without Targets.
- [ ] Unit test: a queued Target message for an older Rotation is dropped, and the player is sent the current one.
- [ ] Unit test: a 429 waits `retry_after`; a 403 is not retried until the next Rotation; other failures stop after the retry limit.
- [ ] Integration test (Firestore emulator, Telegram stubbed): fire a Rotation, kill the process after some sends, restart; each living player has exactly one Target message for that Rotation, carrying their current Target.
- [ ] Integration test: restart after a missed Rotation; the collapsed step's Targets and the re-send together give each living player exactly one message.
- [ ] Written note on this ticket covering each handler's behaviour on an old update.
- [ ] [test-checklist.md](../test-checklist.md) line 65 (with [Deploy to Cloud Run](40-cloud-run-deploy.md)): redeploy mid-Round; the next Rotation fires at its original time and no Target message is missed or doubled.

## Open questions

- **Bot 20, failed sends and blocked users** (default to build; the user may overturn it): 429 waits `retry_after`; other failures get bounded retries; a 403 player is not retried until the next Rotation.
- **Re-sent message wording** (default, not in the spec): the re-send uses the Target on a Rotation message (`🎯 New Target` / name) even when the lost message was a Round start or Resume message; Zone lines are not repeated.
