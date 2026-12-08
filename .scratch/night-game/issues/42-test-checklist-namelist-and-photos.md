# Update the test checklist for the Namelist and photos

Type: task
Status: resolved

## Goal

[test-checklist.md](../test-checklist.md) checks the Namelist, the registration desk, claiming an entry and photo Targets, and no longer checks the typed-name join. A developer can run it against the build once tickets 43 to 47 land. Doc only: no code changes.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). Keep the checklist's form: one line per check, "do this → expect this", in run order.

**Needs line**: add a CSV of sign-ups (a few names, plus one duplicate and one empty row), and a phone with the admin panel open on the Registration desk page.

**Section 1 (Android phone)**: extend the lock-screen line: a Target message with a photo, phone locked → neither the name nor the photo shows on the lock screen. Check an iPhone too.

**Section 2**: rename it "Namelist and joining" and replace lines 18 to 21 (typed name, Name taken, old Ask again, Rename) with the spec's list (Testing and rehearsal, Local dev rehearsal, item 2), one line each:

- CSV import: new names added; the duplicate and the empty row skipped and listed back. Import the same file again → nothing added.
- Add entry → the new entry appears with no photo. Add entry with an existing name in another case → refused, naming the entry.
- Edit name to a name another entry holds → refused.
- On a phone, Take photo with the camera → saved photo shows on the Namelist, upright and small.
- On a phone, Take photo from the photo library → same.
- Desk page shows the entry's join link as a QR code; A scans it with the phone camera and taps Start → A is joined with no typing; the desk page shows "Joined as" A's Telegram name.
- B sends Start and types part of a name with one unclaimed match → Is this you? with the photo; No → asked to type again; type again, Yes → joined.
- Name search with several matches → Which one is you? with one button per name; a button → Is this you?.
- Name search with too many matches → asked for more of the name. With no match → told to try again or see HQ.
- Is this you? for an entry with no photo → asked by name only.
- C claims A's entry (join link or Yes) → Already claimed; A is not told; the entry's row on the panel shows C's flag; Dismiss flag clears it.
- GM presses Ask again on a player → they get the Ask again message, leave the Roster, and the entry shows not joined; the rightful owner claims it.

**Section 3 (Deathmatch)**:
- Line 27 or 28: Target messages carry the Target's photo; a player whose Target has no photo gets the name only.
- New line: retake a player's photo mid-Round → nobody is messaged; their Hitman's next Target message shows the new photo.
- Line 29: A scans their Target's code → A gets two messages, the Kill with the right count, then the new Target with its photo.
- Line 42: "A new account joins mid-Round" → "A new account claims an entry mid-Round".
- Line 43: Remove also frees the entry (shows not joined).

**Section 4 (Battle Royale)**: line 54 "joins" → "claims an entry".

**Section 5 (Cloud Run)**:
- Line 67: the 50-message burst sends Target photos by `file_id` and all arrive within a few seconds.
- New line: on a phone over mobile data, the desk page takes and saves a photo.

**Line numbers**: tickets 33, 40 and 41 cite checklist lines by number. After the edit, append a dated line under `## Comments` on 33, 40 and 41 mapping each old line number they cite to its new number. Do not rewrite their bodies.

## Not in scope

- Running the checklist: [Run the dev rehearsal checklist end to end (manual)](41-local-rehearsal.md), [Device check](33-device-check.md), [Registration day and after camp (manual)](48-registration-day-and-after-camp.md).
- Any code.

## Spec sections

In [spec.md](../spec.md):
- Testing and rehearsal: Local dev rehearsal (items 1 to 5)
- Message catalogue: Voice rules 3 (lock-screen preview)

## Acceptance

- [x] Section 2 has no line about typing a free name, "Name already taken" or Rename.
- [x] Every item of the spec's Local dev rehearsal list 1 to 5 has a checklist line.
- [x] Each new line names the action and the expected result.
- [x] Tickets 33, 40 and 41 each have a dated comment mapping old line numbers to new ones.

## Open questions

- **Lock-screen photo preview** (spec Open questions, bot 19): does not block; the line checks it.
- **Photo consent** (Namelist and photos 1): does not block; use test accounts' own photos for the rehearsal.

## Comments

2026-12-08: checklist updated (doc only). Section 2 runs as one story: photos on A's (camera) and B's (library) entries, C's left without one so the no-photo lines (Is this you? by name, Target by name only) have a subject; A joins by the join link, B by name search, C tries several/too-many/no-match searches and A's join link (Already claimed, flag) before claiming its own entry; Ask again is pressed on B, who reclaims. The CSV must hold A's, B's and C's names. Line numbers mapped in comments on 33, 40 and 41; section 1 keeps its numbers. Nothing run against the build.
