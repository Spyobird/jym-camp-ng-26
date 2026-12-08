# Target photos, and a Kill by scan as two messages

Type: task
Status: open
Blocked by: 44, 45

## Goal

Every message that hands a player a Target carries the Target's registration photo, with the text as its caption. A Target with no photo is sent by name only, as now. Is this you? carries the candidate's photo, and Joined carries the player's own. A scan Kill with a new Target arrives as two messages: the Kill, then the new Target with its photo. A broken photo never stops a player getting their Target.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md).

**Environment limits**: Java here is 1.8, so the Firestore emulator cannot run; Firestore code is untested locally and emulator tests skip without `FIRESTORE_EMULATOR_HOST`. Never call the real Telegram API: test the queue with a stubbed `Api`, as `src/bot/sendQueue.test.ts` does. Real phones (photo arriving, lock-screen preview, burst of 50) are the human's: checklist sections 1, 3 and 5. Nothing is deployed by an agent.

### Kill by scan as two messages (`src/engine/scan.ts`, `src/bot/messages.ts`)

- `killByScan(dead, kills)` loses its target argument: `✅ Ben K is down. That's 3.` It is a plain message: no `targetRotation`, no `textIfHeld`.
- When the scanner is the dead player's current Hitman and inherits a Target, a second message follows it: New Target after a Kill by scan, the same text as `newTarget`, with `targetRotation` and the Target's photo. If it is held back or fails, the Kill message still stands.
- `inheritedTarget` is reordered: `🎯 New Target. Your last one is already down.` then the name. It is also the line a Remove's and an Ask again's Hitman gets.
- `textIfHeld` stays (Zone lines use it in `src/engine/zones.ts`). Update the `Outbound` comment in `src/bot/sendQueue.ts`, which says a Kill by scan uses it. The queue's path that retries a failed Kill by scan's Kill line alone becomes the ordinary non-Target retry.

### Which messages carry a photo

- `Outbound` gains the Namelist entry whose photo it carries (for example `photoEntryId`). Set it to the Target's entry on: Round start (`startRound`, `src/engine/round.ts`), the Rotation message (`rotationStep`, so Resume in `src/engine/pause.ts` and Zone lines in `withZoneLines` keep it), Inherited Target (`repairRing`, `src/engine/death.ts`), New Target after a Kill by scan, and the re-send (`src/engine/resend.ts`). Take the entry from `Game.roster` (ticket 45 adds `entryId`).
- Is this you? (the candidate's entry) and Joined and the late joiner messages (the player's own entry). Send these through the send queue, or through the same photo-send function, so they share the `file_id` path. Is this you? keeps its [Yes] [No] buttons and Joined its [Show my code] button.
- No other message carries a photo (Voice rules 8). A held-back Target message's `textIfHeld` fallback is never a photo.

### The photo send path (`src/bot/sendQueue.ts`)

When a message names an entry, look the entry up in the live cache's Namelist at send time (so a retake or a name edit since the message was queued is used):
- `photoFileId` set: `sendPhoto` with the `file_id`, the text as caption, `protect_content: true`, and its buttons.
- `photoAt` set but no `photoFileId`: read `photos/{entryId}` (outside any transaction), upload it with `sendPhoto`, and store the largest size's `file_id` on the entry in a transaction that writes it only if `photoAt` is unchanged (a retake meanwhile wins). Remember it in the queue too, keyed by entry and `photoAt`, so the next send does not upload again before the listener catches up.
- No photo, or text over 1024 characters: `sendMessage`, as now.
- A `sendPhoto` refused with 400: clear the entry's `photoFileId` (only if it is still the one that failed) and send the same message at once as text. Handle this before the existing 4xx "blocked" rule, which must stay for 403 and for a text send that fails with 400. Every other failure (403, 429, network, timeout) follows the existing rules unchanged, including the Target re-send.
- Wire the cache, the photo read and the `file_id` write into `createSendQueue` from `src/main.ts`.

**Burst script** (`scripts/burst.ts`, ticket 40): let it name an entry with a photo, so line 67 sends photos by `file_id`. Do not run it.

## Not in scope

- A spoiler on the photo (`has_spoiler`): only if the lock-screen check shows the photo ([Device check](33-device-check.md)).
- Deleting photo messages from chats after camp: not decided (spec Open questions, Namelist and photos 12).
- Changing the re-send, pacing or retry rules: unchanged (ticket 39).

## Spec sections

In [spec.md](../spec.md):
- Message catalogue: Voice rules 3, 6, 7, 8; Delivery rules (Photos); Joining and the Roster (Is this you?, Joined, late joiners); Round start and Targets (all rows)
- Death by scan: Step 5 (the messages table)
- Architecture: Message sending (Photos); Datastore (the photo is never read in a command's transaction)
- Live updates (the send queue reads `file_id`s from the cache)
- Telegram platform constraints: Photo reuse; `sendPhoto`; Bursts

## Acceptance

- [ ] Engine test: an accepted scan where the scanner inherits sends Kill by scan (no Target, no photo) then New Target with `targetRotation` and the Target's entry, in that order; a scan by a mint-time Hitman after a Rotation sends Kill by scan only, and the current Hitman gets Inherited Target with the new wording.
- [ ] Engine tests: Round start, a Rotation, Resume, a Zone-line Rotation message, Inherited Target and the re-send each name the Target's entry; no other message does.
- [ ] Queue test (stubbed API): an entry with a `file_id` → `sendPhoto` with that `file_id`, the caption and `protect_content`.
- [ ] Queue test: an entry with a photo and no `file_id` → one upload, the `file_id` stored; a second send right after uses the `file_id`, with no second upload.
- [ ] Queue test: a retake between the upload and the store → the `file_id` is not stored.
- [ ] Queue test: `sendPhoto` fails with 400 → the `file_id` is cleared and the same text goes at once as a text message; a 403 is still not retried.
- [ ] Queue test: text over 1024 characters, and an entry with no photo → `sendMessage`.
- [ ] Queue test: a held Target message with `textIfHeld` sends the text only, no photo.
- [ ] Bot test: Is this you? goes out as a photo with [Yes] [No] when the entry has one, as text when not; Joined carries the player's own photo and [Show my code].
- [ ] Emulator test written for the `file_id` store (skips without `FIRESTORE_EMULATOR_HOST`). Unticked until run.
- [ ] Existing tests still pass.

## Open questions

- **Kill by scan split in two, Inherited Target reordered** (spec Open questions, Namelist and photos 7): confirmed by the user on 2026-12-08, build as the spec says.
- **Remove and inherited Target wording** (Telegram bot 11): does not block; a Remove's Hitman gets the reordered Inherited Target line.
- **Lock-screen preview of a photo** (Telegram bot 19): does not block; no spoiler unless the device check shows the photo.
- **Rate limits** (Telegram bot 20): does not block; a photo by `file_id` counts as one message, and the pacing is unchanged.
- **Deleting photo messages after camp** (Namelist and photos 12): does not block; not built.
