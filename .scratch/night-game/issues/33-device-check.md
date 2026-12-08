# Device check: Android scan and lock-screen preview (manual, early)

Type: task
Status: open
Blocked by: 27

## Goal

Manual (HITL). As soon as scanning works on localhost, the developer runs section 1 of [test-checklist.md](../test-checklist.md) on a real Android phone and an iPhone, records the results, and decides whether [Mini App scanner fallback (only if the Android scan fails)](34-mini-app-scanner.md) is needed. Do this before the rest of the build: a failure adds a ticket.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). The Android camera route is an untested assumption (spec, Known device facts and limits); a second account as scanner has never been tried either. This check covers both.

**Setup**
- The service running on localhost with the Firestore emulator and the bot on long polling. Not on the night, and not while a deployed test is running: local polling takes the bot away from the deployed service.
- Two Telegram accounts: **A** on the Android phone, **B** on an iPhone. Both joined the Roster.
- Start a Deathmatch Round with only A and B. In a ring of two, each is the other's Target and Hitman, so either can scan the other's code. Use a long time limit.
- Record before starting: Android phone model and Android version, the camera app used (the phone's own camera; note it if Google Lens or another app was needed), Telegram app version on each phone, iPhone model and iOS version.
- Run lines 13 and 14 first: they need no Kill, so the Round of two stays intact for them.

**Line 11: Android camera scan.** B taps Show my code. A opens the Android phone's own camera and points it at B's screen, taps the link, taps Start in Telegram.
- Record: does the camera recognise the code; does the link open the Telegram app at the bot chat (not a browser page); does the Start button appear; does A get `✅ Ben K is down. That's 1.` (B's name); does B get the death message; does the death appear in the panel's death list as "scan".
- Pass: the Kill is recorded.

**Line 12: dark, dimmed screen.** In a dark room, B dims their screen, taps Show my code; A scans and taps Start. Each run kills B, so reset between runs: Revive B if [Change puller, Revive, Returned and its undo](29-change-puller-revive-returned.md) is built (B rejoins the ring at the next Rotation), otherwise restart the service with fresh emulator data, rejoin both accounts and start a new Round.
- Record: seconds from B's tap on Show my code to A's Kill message, for three runs.
- Pass: every run under 30 seconds.

**Line 13: screenshot of the code, on Android.** Swap roles so the code is on the Android phone: A taps Show my code and tries to screenshot it.
- Record: blocked (error or black image) or not. The spec does not rely on this; a "not blocked" result is recorded, not fixed.

**Line 14: lock-screen preview.** Lock both phones with default notification settings. Trigger a message that carries a Target: the Round start message (`🎯 Deathmatch is live. …` / `Your Target: …`), and a Rotation message (`🎯 New Target` / name) if [Rotation driver: ticks every five minutes with new Targets](24-rotation-driver.md) is built.
- Record, per phone and per message: what the lock-screen notification shows, and whether the Target's name is visible without unlocking.
- Pass: the name is not on the lock screen on either phone.
- If the name shows: switch every Target name line to Telegram's spoiler formatting (the spec's fallback, Voice rules rule 3): Round start (both modes), Target on a Rotation, Kill by scan with inherited Target, Inherited Target, Resume, and the Zone warning and closure messages' Target block. Re-run line 14 and record the result.

**Recording**
- Tick or annotate lines 11 to 14 in [test-checklist.md](../test-checklist.md).
- Append an `## Answer` section to this ticket with a table: check, Android result, iPhone result (where run), and the recorded timings and versions.
- Then:
  - Android scan passed (line 11): set [Mini App scanner fallback (only if the Android scan fails)](34-mini-app-scanner.md) to `Status: resolved` with an `## Answer` line "Not needed: the Android camera scan passed in the device check", and resolve this ticket.
  - Android scan failed: leave 34 open, add a comment to it with what failed, and ask the user its blocking question before it starts.

## Not in scope

- The rest of the rehearsal checklist: [Run the dev rehearsal checklist end to end (manual)](41-local-rehearsal.md).
- Building the Mini App scanner: [Mini App scanner fallback (only if the Android scan fails)](34-mini-app-scanner.md).

## Spec sections

In [spec.md](../spec.md):
- Known device facts and limits (including Fallback if the Android camera scan fails)
- Testing and rehearsal: Local dev rehearsal, item 1
- Message catalogue: Voice rules, rule 3

## Acceptance

- [ ] Line 11 run and recorded: Android camera scan → Telegram opens, Start, Kill recorded.
- [ ] Line 12 run and recorded: three dark, dimmed-screen scans with timings, each under 30 seconds.
- [ ] Line 13 run and recorded: screenshot blocked or not, on Android.
- [ ] Line 14 run and recorded on Android and on the iPhone; if the name leaked, spoiler formatting added and line 14 re-run.
- [ ] `## Answer` written in this ticket; checklist lines ticked or annotated.
- [ ] Ticket 34 resolved as not needed, or left open with a comment saying it is needed.

## Open questions

- **Lock-screen preview** (spec Open questions, bot 19): this ticket answers it.

## Comments

2026-12-08: scope change from [42](42-test-checklist-namelist-and-photos.md) and [47](47-target-photos-and-kill-split.md): the lock-screen line now also checks that a Target's photo does not show. Run that part once 47 is built (or in [48](48-registration-day-and-after-camp.md), step 5); checklist line numbers shift with 42.

2026-12-08: checklist line numbers after [42](42-test-checklist-namelist-and-photos.md): lines 11, 12, 13 and 14 keep their numbers. Line 14 now reads "a Target message with a photo … neither the name nor the photo shows".
