# Run the dev rehearsal checklist end to end (manual)

Type: task
Status: open
Blocked by: 22, 25, 33, 38, 39, 40

## Goal

Manual (HITL): the developer runs [test-checklist.md](../test-checklist.md) sections 2 to 5 in order (2 to 4 on localhost, 5 on the deployed service), ticks or annotates every line, and files a ticket for each failure. Section 1 was run by [Device check: Android scan and lock-screen preview (manual, early)](33-device-check.md). This ticket is the developer's; a coding agent does not run it.

## Scope

The checklist is the script. This ticket says how to run it, what to record and what to do when a line fails. The rules behind each line are in [spec.md](../spec.md) and in the ticket that owns the line.

### Before starting

- All blocking tickets resolved. If [Device check](33-device-check.md) activated [Mini App scanner fallback (only if the Android scan fails)](34-mini-app-scanner.md), that ticket must be resolved too, or the Android scans in sections 3 and 4 cannot pass.
- The user has answered the blocking questions on [Final arena triggers and the Safe period](37-safe-period.md) and [Final arena: arena deaths and confirming the winner](38-final-arena.md) (both tickets are built to them).
- Write down the commit hash under test.
- Phones: accounts A, B and C, one on Android. Lines 42 and 54 say "a new account joins mid-Round", so have a fourth account ready, or use an account removed earlier (that makes it a rejoin, which is also a late join; note which you used).
- Localhost for sections 2 to 4: a fresh Firestore emulator (empty Roster), the service on long polling, the admin panel open on one laptop and the TV board open in another window. For line 40, a second admin panel (another browser or laptop).

### Running sections 2 to 4 (localhost)

- Run the lines in order. You own timing and drill order within a section.
- Section 3: pick a Deathmatch time limit long enough for lines 28 to 43 (several Rotations). Line 44 needs the time limit itself to run out, not End Round now.
- Section 4: with three players, the first death (line 53) leaves two living. Pick the Zone closing Rotations and the arena trigger count so that lines 51 and 52 happen before the Safe period starts (a trigger count of 2 fires on the first death), or use Start Final arena for line 55. The Final arena (line 56) needs at least two survivors; record one arena death so one remains for line 57.

### Running section 5 (deployed service)

- Stop the localhost service first: one bot token has one receiver, and polling takes the bot away from Cloud Run. Restart or redeploy the Cloud Run service afterwards if localhost ran with the real token.
- Line 64 needs three Rotations untouched; note the start time and each Rotation's arrival time.
- Line 65: note the expected time of the next Rotation before redeploying; after it, check each account received exactly one Target message for that Rotation, check the board's "connection lost" mark appeared and cleared by itself, and compare Kill counts before and after.
- Line 67 uses the burst script from [Deploy to Cloud Run](40-cloud-run-deploy.md).

### What to record

- In [test-checklist.md](../test-checklist.md): tick `[x]` each line that passes. For a line that fails, leave it unticked and add after it: the date, what happened, and a link to the failure ticket.
- In this ticket, under `## Answer`: the date, the commit hash, the phones (model, OS, Telegram version), pass and fail counts per section, the list of failure tickets, and the known deviations below.

### Known deviations (record, do not file)

- Line 27 expects a count alive on the board in Deathmatch. The board shows it in Battle Royale only (spec's reading; [TV board](25-tv-board.md), Admin 6). Record what the board showed. File a ticket only if the user decides Deathmatch should show it.

### When a line fails

1. Note exactly what you did and what you saw (screenshots of both phones and the panel or board help).
2. File a new ticket in `.scratch/night-game/issues/`, numbered after the last existing one, in the same format as the others: `Status: open`, a Goal stating the behaviour the line expects, the steps and what happened, the checklist line number, the owning ticket and the spec section.
3. Link it from the checklist line.
4. Carry on with the next line, unless the failure stops later lines from running (for example a Round cannot start). Then stop the section and come back once the fix lands.
5. After a fix, re-run the failed line, and any line in the same section the fix could have changed.

Fixing failures is not part of this ticket.

## Not in scope

- Section 1 (Android scan, dark scan, screenshot, lock-screen preview): [Device check: Android scan and lock-screen preview (manual, early)](33-device-check.md).
- Fixing any failure: each gets its own ticket.
- A rehearsal with GMs or stand-in players, and the venue's internet: not rehearsed (spec, Testing and rehearsal).

## Spec sections

In [spec.md](../spec.md):

- Testing and rehearsal: Local dev rehearsal; Untested before the night
- Operations on the night: Before each Round; Service outage procedure; Venue-link drop procedure

## Acceptance

- [ ] Every line of sections 2 to 5 (lines 18 to 21, 27 to 45, 49 to 57, 63 to 68) is ticked, or annotated with a failure ticket or a known deviation.
- [ ] `## Answer` filled in as above.
- [ ] Every failure ticket is filed and linked.

## Open questions

- **Admin 6, Deathmatch count alive on the board** (built to the spec's reading in [TV board](25-tv-board.md)): line 27 will show that choice; see Known deviations.

## Comments

2026-12-08: scope change from [42](42-test-checklist-namelist-and-photos.md) to [47](47-target-photos-and-kill-split.md): section 2 becomes Namelist and joining (CSV import, desk photo, join link, name search, claim flags, Ask again as a Remove) and sections 3 to 5 gain photo lines. Also blocked by 42 to 47; 42 maps the old line numbers in this ticket to the new ones.

2026-12-08: checklist line numbers after [42](42-test-checklist-namelist-and-photos.md): section 2 lines 18 to 21 are replaced by lines 18 to 29 (Namelist and joining). Section 3: 27 → 35, 28 → 36, 29 to 45 → 38 to 54 (so 40 → 49, 42 → 51, 43 → 52, 44 → 53, 45 → 54, and "28 to 43" → "36 to 52"); new line 37 (photo retake). Section 4: 49 → 58, 51 to 57 → 60 to 66 (51 → 60, 52 → 61, 53 → 62, 54 → 63, 55 → 64, 56 → 65, 57 → 66). Section 5: 63 to 68 → 72 to 77; new line 78 (desk photo over mobile data). Acceptance range becomes lines 18 to 29, 35 to 54, 58 to 66, 72 to 78. Lines 51 and 63 now read "a new account claims an entry mid-Round": the fourth account needs an unclaimed Namelist entry (Add entry one).

2026-12-08: GM-side dry run by a coding agent, in the devcontainer, at commit 4456ad9 plus uncommitted devcontainer and ticket edits. Not the rehearsal: no phone was used and no checklist line is ticked. The service ran on polling against the emulator; six Namelist entries were claimed for made-up Telegram accounts through the real claim transaction, and everything else went through the admin API. Every bot send failed with "chat not found" (expected), so no message delivery, scan, code, photo or page rendering was exercised. State was read from the emulator and from `/api/admin/state` and `/api/board`.

What held (checklist section in brackets):
- [2] CSV import adds new names and lists the empty row and the duplicate; a second import adds nothing; a file with no name column is refused; Add entry and Edit name refuse a taken name in another case; the join link QR is served; the admin API answers 401 without the cookie.
- [3] Deathmatch, five players, 12-minute limit: one ring, nobody their own Target. HQ entry with a recent Hitman credits the Kill and repairs the ring; a second entry for the same player is refused with the first record; "no Kill" credits nobody; two entries for one player at once leave one death and one Kill. Change puller moves the Kill. Revive removes the death and its Kill; Returned and its undo work, and both refuse a living player. Pause stops the clock and the board says PAUSED; HQ entry stays open; Resume deals a new Rotation with the revived and Returned players back in the ring, and the end time moves by the length of the Pause. A claim mid-Round waits and joins at the next Rotation. Remove repairs the ring with no Kill.
- [3, outage] The service was stopped for five and a half minutes across a Rotation. On restart it ran the missed Rotation at once and the next one fired on the original grid; Kills and deaths were intact.
- [3] The time limit led to Wrap-up on time: HQ entry and Change puller still worked, Pause and Start were refused. Confirm result gave the ranking (most Kills first) and every later correction was refused.
- [4] Battle Royale, the same Roster with Kills back at zero: bad Zone order and a trigger count of 1 are refused. The first Zone's warning is on the board from the start. Hold Zone pushes every open Zone back one Rotation and clears the warning. Start Final arena and its undo work; the undo is refused once the living count is at the trigger. Returned is refused. A claim mid-Round is told it is in from the next Round. At the next Rotation the Safe period started with every Zone closed and the ceasefire on the board; Pause and Resume there restart the five minutes. The Final arena followed one Rotation later with the clock stopped. Confirm is refused while more than one is living; arena deaths count no Kill and refuse a repeat or an NPC; with one left, Confirm names the winner.

Nothing failed. Two behaviours to know when running the real thing. Resume always starts a full five-minute Rotation rather than the remainder of the interrupted one, as the spec reads. A removed player still appears in the Deathmatch result ranking with their Kills; the spec leaves that open (Open questions, "Deathmatch ties and removed players in the result"), so it is a default, not a decision.

The made-up players were removed afterwards; their six Namelist entries (Ana L, Ben K, Cat M, Dan P, Eve R, Fay S) are left unclaimed in the emulator, which loses its data when its container restarts.

