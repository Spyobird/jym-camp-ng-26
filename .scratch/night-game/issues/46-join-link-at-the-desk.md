# Join link at the registration desk

Type: task
Status: resolved
Blocked by: 44, 45

## Goal

After taking a photo, the desk page shows the entry's join link as a large QR code. The player scans it with their phone camera, taps Start, and is on the Roster with no typing. The desk page then shows "Joined as <Telegram name>".

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). Message text lives in `src/bot/messages.ts`, as written in the spec.

**Environment limits**: Java here is 1.8, so the Firestore emulator cannot run; Firestore code is untested locally and emulator tests skip without `FIRESTORE_EMULATOR_HOST`. Never call the real Telegram API in tests: inject the bot username. Scanning the QR with a real phone is the human's (checklist section 2). Nothing is deployed by an agent.

**Bot** (`src/bot/bot.ts`): a `/start` payload that starts with `join_` is a join link, never a scan. Every other payload is scan handling, unchanged.
- The rest of the payload is the entry ID. Run ticket 45's claim, with no Is this you? step.
- Replies: the claim's reply (Joined or a late joiner's, with [Show my code]); Already claimed, with a flag on the entry; Already on the Roster; Bad join link for an ID that names no entry. Check the ID's shape before it becomes a document path, as `src/store/rounds.ts` does for tokens.

**Bot username**: the service needs it to build `https://t.me/<bot_username>?start=join_<entryId>`. Get it once at boot (`bot.init()` or `getMe` in `src/main.ts`) and pass it to `createApp`. A boot failure to get it is logged, and the QR route answers 503 until it is known.

**Route**: `GET /api/admin/namelist/:id/join-qr` returns a PNG of the join link, made with `qrPng` (`src/bot/qr.ts`). Behind the passcode. 404 unknown entry.

**Desk page** (ticket 44):
- After a save, or straight away for an entry with no photo, show the join link as a large QR code, sized to fill the phone's width.
- A Show join link button on any unclaimed entry, so a GM can show it again at any time (after Ask again, or for someone with no photo).
- When the entry becomes claimed (seen by the panel's polling), replace the QR with "Joined as <Telegram name>". For an entry already claimed, show the holder instead of the QR.

**Old updates**: a `/start join_` replayed after an outage claims the entry if it is still unclaimed, as a fresh one would. Note this in a comment on this ticket.

## Not in scope

- The claim itself and its refusals: [Join by claiming a Namelist entry](45-claim-by-name-search.md).
- The player's photo on the Joined message: [Target photos](47-target-photos-and-kill-split.md).
- Expiring or signing join links: the spec says they never expire and are not secret.

## Spec sections

In [spec.md](../spec.md):
- Join flow: Registration desk and the join link
- Commands and buttons: What the bot offers (`/start join_<entryId>`)
- Message catalogue: Joining and the Roster (Bad join link, Already claimed, Already on the Roster)
- Death by scan: Step 4 (the `join_` prefix is never a scan)
- Token and code rules: Join links
- Admin panel: Registration desk (Join link)

## Acceptance

- [x] Bot test (stand-ins, stubbed API): `/start join_<id>` for an unclaimed entry from a new account → claimed, Joined sent, no Is this you?.
- [x] Bot test: the same link from a second account → Already claimed and a flag; from an account on the Roster → Already on the Roster; `join_nonsense` → Bad join link.
- [x] Bot test: a 22-character token payload still goes to scan handling.
- [x] Route test: the QR route returns a PNG for a known entry, 404 for an unknown one, 401 without the session; the PNG decodes to the join link (or the test checks the text passed to `qrPng`).
- [x] Manual, Chrome device mode with a stand-in: save a photo, see the QR; mark the entry claimed in the stand-in and see "Joined as" within a few seconds; a claimed entry shows its holder.
- [x] Existing tests still pass.

## Open questions

- **No Is this you? on the join link** (spec Open questions, Namelist and photos 5): does not block; build the spec's default.
- **New join wording** (Namelist and photos 8): does not block; carry the "(draft)" lines as written.

## Comments

2026-12-08: Built.

- **Bot**: `/start join_<entryId>` checks the ID against `/^[\w-]{1,64}$/`, then runs `players.claim` with no Is this you?. Replies: Joined (or a late joiner's) with [Show my code]; Already claimed (the claim flags the entry); Already on the Roster; Bad join link for a malformed ID or `badEntry`. The claim's replies are a shared `claim(ctx, entryId)` helper in `src/bot/bot.ts`, also used by the `yes:` button. New message `badJoinLink()` in `src/bot/messages.ts`. Any other payload is still a scan: the existing 22-character token test covers it, and the join test checks that no scan command runs.
- **Bot username**: `src/main.ts` awaits `bot.init()` (getMe) before `createApp` and logs a failure. `createApp` takes `botUsername: () => string | undefined`, which main reads from `bot.isInited()`. If boot's getMe fails, polling's `bot.start` or the first webhook update runs init again, and the username shows up then.
- **Route**: `GET /api/admin/namelist/:id/join-qr` (behind the session) returns 404 for an entry not in the live cache, 503 until the username is known, otherwise `image/png` from `qrPng('https://t.me/<username>?start=join_<id>')`.
- **Desk page**: an unclaimed entry shows the QR at once if it has no photo, after a save, or after a Show join link tap. A claimed entry shows "Joined as <Telegram name @username>" in place of the QR and the button. Polling replaces the QR when the claim lands. The "not joined" line shows only while unclaimed.
- **Old updates**: a replayed `/start join_<id>` runs the same claim transaction against the state at the time it is handled. If the entry is still unclaimed, it claims it as a fresh scan would; otherwise it gets Already claimed (plus a flag) or Already on the Roster. It can never make a second claim.
- **Manual check** (Chrome, `createApp` on in-memory stand-ins, bot username stubbed): an entry with no photo showed the QR straight away. An entry with a photo showed Show join link; saving a new photo showed the QR, and Chrome's BarcodeDetector read it as `https://t.me/night_game_bot?start=join_e2`. Marking the entry claimed in the stand-in brought up "Joined as Johnny Doe @jdoe" after 3 s. An already-claimed entry showed its holder with no QR or button. Not seen at phone width (the window would not narrow; ticket 48's phone check). No real phone scan (checklist section 2).
- **Unverified**: `bot.init()` at boot never ran, since the real Telegram API is off limits. `players.claim`'s Firestore transaction is still untested, as noted on ticket 45.
- **Caveat**: the desk decides "no photo, show the QR at once" when it opens an entry, from the last poll. An entry whose photo was saved elsewhere less than one poll earlier may open with its QR showing. That is harmless.
