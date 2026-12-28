# Night Game test checklist

The checklist for [Rehearsal plan](issues/17-rehearsal-plan.md), in the order to run it. Each line is: do this → expect this. The rules behind each line are in the tickets on the [map](map.md).

Needs: 3 Telegram accounts (A, B, C), one of them on an Android phone, and the admin panel and TV board open; a CSV of sign-ups (a few names including A's, B's and C's, plus one duplicate and one empty row); a phone with the admin panel open on the Registration desk page. Use the test accounts' own photos.

## 1. Android phone (do first)

If the scan fails here, the Mini App scanner has to be built.

- [ ] Scan a code with the Android camera → Telegram opens, tap Start, the Kill is recorded.
- [ ] Same scan in the dark at a dimmed screen → works in under 30 seconds.
- [ ] Screenshot the code → blocked, or note that it isn't.
- [ ] Receive a Target message with a photo with the phone locked → neither the name nor the photo shows on the lock screen. Check an iPhone too.

## 2. Namelist and joining

- [ ] Import the CSV → new names added; the duplicate and the empty row skipped and listed back. Import the same file again → nothing added.
- [ ] Add entry → the new entry appears with no photo. Add entry with an existing name in another case → refused, naming the entry.
- [ ] Edit name to a name another entry holds → refused.
- [ ] On a phone, Take photo for A's entry with the camera → the saved photo shows on the Namelist, upright and small.
- [ ] On a phone, Take photo for B's entry from the photo library → the saved photo shows on the Namelist, upright and small. Leave C's entry without a photo.
- [ ] Desk page shows A's entry's join link as a QR code; A scans it with the phone camera and taps Start → A is joined with no typing; the desk page shows "Joined as" A's Telegram name.
- [ ] B sends Start and types part of B's name with one unclaimed match → Is this you? with the photo; No → asked to type again; type again, Yes → joined.
- [ ] C sends Start and types part of a name with several matches → Which one is you? with one button per name; a button → Is this you?; No.
- [ ] C types a name with too many matches → asked for more of the name. With no match → told to try again or see HQ.
- [ ] C scans A's join link → Already claimed; A is not told; A's entry on the Namelist shows C's flag; Dismiss flag clears it.
- [ ] C searches C's name → Is this you? by name only (no photo); Yes → joined.
- [ ] GM presses Ask again on B → B gets the Ask again message, leaves the Roster, and B's entry shows not joined; B claims it again by name search.

## 3. Deathmatch Round

Start a Deathmatch with A, B and C.

- [ ] Round starts → each player gets one Target, never themselves; the TV board shows the timer and count alive.
- [ ] On the Android phone and an iPhone, after the Round start → a "💀 Show my code" button sits below the text box; close the chat and reopen it → still there; tap it → the code arrives.
- [ ] Wait one Rotation → everyone gets a new Target, with the Target's photo; a player whose Target has no photo (C) gets the name only.
- [ ] GM retakes a player's photo mid-Round → nobody is messaged; their Hitman's next Target message shows the new photo.
- [ ] A's Target shows their code, A scans it → A gets two messages, the Kill with the right count, then the new Target with its photo; the board's Kills go up; the board does not name the victim.
- [ ] A scans the same code again → A is told it is already on the record; B gets nothing.
- [ ] Someone who is not the Hitman scans a code → refused, both phones told why.
- [ ] Mint a code, wait over 2 minutes, scan → refused.
- [ ] Mint a code, wait for a Rotation, the Hitman from mint time scans within two minutes → accepted, and the dead player's current Hitman gets the inherited Target.
- [ ] A dead player scans their Target's code → refused.
- [ ] GM presses Returned for the dead player → they get a Target at the next Rotation.
- [ ] GM makes an HQ entry with a recent Hitman as puller → Kill credited.
- [ ] GM makes an HQ entry with "no Kill" → death recorded, nobody credited.
- [ ] GM uses Change puller on that death → the Kill moves.
- [ ] GM uses Revive on a death → the player is back at the next Rotation.
- [ ] Two GMs enter the same death at once → one death, one Kill.
- [ ] GM presses Pause → no Targets, scans refused, clock stopped. Resume → play continues.
- [ ] GM sends a Broadcast with `*stars*` and `<b>tags</b>` in it → the panel asks "Send to 3 players?"; confirm → every player, the dead one too, gets it on their phone under "📣 Word from HQ, 47:" with the text as typed; the Show my code button is still below the text box; the panel says "Sent to 3 players."; the TV board shows nothing.
- [ ] GM gives a player 2 on their row and presses Save → their phone shows "✅ HQ credits you 2 for the side job. That's N. Keep going, 47."; the row shows "N Kills, 2 bonus"; the TV board's Top Kills shows N. GM saves −2 → "✅ Correction from HQ: 2 taken off your count." and the count is back; −1 more is refused with "Only 0 Bonus Kills to take back."
- [ ] A new account claims an entry mid-Round → gets a Target at the next Rotation.
- [ ] GM removes a player → their Hitman gets a new Target, nobody gets a Kill; the entry shows not joined.
- [ ] Time limit runs out → Wrap-up: no Targets, HQ can still enter and correct deaths.
- [ ] GM confirms the result → most Kills wins; nothing can be changed after.

## 4. Battle Royale Round

Start a Battle Royale with two Zones and one arena. The Roster should carry over; Kills should not.

- [ ] Round starts → each player gets one Target; the board shows the Zones.
- [ ] One Rotation before a Zone closes → warning sent. On the closing Rotation → Zone shown closed.
- [ ] A scans their Target → Target is dead for good, no Returned button.
- [ ] A new account claims an entry mid-Round → told they are in from the next Round.
- [ ] Safe period starts → nobody has a Target, scans refused.
- [ ] Final arena starts → no Targets; a GM records deaths; no Kills are counted.
- [ ] GM confirms the winner → Round ends with the last player alive as winner.

## 5. Cloud Run

On the deployed service, not localhost.

- [ ] Send Start to the bot after it has sat idle → reply within a few seconds.
- [ ] Start a Round and touch nothing for three Rotations → all three fire on time.
- [ ] Redeploy mid-Round → the next Rotation fires at the original time, no missed or doubled Target messages, the board reconnects by itself, all Kills still there.
- [ ] Check the instance count during a Round → always exactly one.
- [ ] Send 50 Target messages with photos in one burst (a test script is fine) → photos go by `file_id`; all arrive within a few seconds.
- [ ] Open the admin panel on the HQ laptop → the passcode works on the real URL.
- [ ] On a phone over mobile data, open the Registration desk page and Take photo → the photo is saved.
- [ ] Start a Round at 5-minute Rotations and touch nothing for three Rotations → each fires on time.
