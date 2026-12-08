# Join link at the registration desk

Type: task
Status: open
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

- [ ] Bot test (stand-ins, stubbed API): `/start join_<id>` for an unclaimed entry from a new account → claimed, Joined sent, no Is this you?.
- [ ] Bot test: the same link from a second account → Already claimed and a flag; from an account on the Roster → Already on the Roster; `join_nonsense` → Bad join link.
- [ ] Bot test: a 22-character token payload still goes to scan handling.
- [ ] Route test: the QR route returns a PNG for a known entry, 404 for an unknown one, 401 without the session; the PNG decodes to the join link (or the test checks the text passed to `qrPng`).
- [ ] Manual, Chrome device mode with a stand-in: save a photo, see the QR; mark the entry claimed in the stand-in and see "Joined as" within a few seconds; a claimed entry shows its holder.
- [ ] Existing tests still pass.

## Open questions

- **No Is this you? on the join link** (spec Open questions, Namelist and photos 5): does not block; build the spec's default.
- **New join wording** (Namelist and photos 8): does not block; carry the "(draft)" lines as written.
