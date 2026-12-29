# Night Game test checklist

The checklist for [Rehearsal plan](issues/17-rehearsal-plan.md), in the order to run it. Each line is: do this → expect this. The rules behind each line are in the tickets on the [map](map.md).

Needs: 4 Telegram accounts (A, B, C, and D, the "new account" that joins in the middle of a Round), one of them on an Android phone, and the admin panel and TV board open; a CSV of sign-ups (a few names including A's, B's, C's and D's, plus one duplicate and one empty row); a phone with the admin panel open on the Registration desk page. Use the test accounts' own photos. For section 6: one iPhone and one Android, each with a browser.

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

- [ ] Round starts → each player gets one Target, never themselves; the TV board shows the timer and the time left in the Round.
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

Start a Battle Royale with two Zones and one arena, at least three players on the Roster, and 2 as the living count that starts the Final arena. The Roster should carry over; Kills should not.

- [ ] Round starts → each player gets one Target; the board shows the Zones.
- [ ] One Rotation before a Zone closes → warning sent. On the closing Rotation → Zone shown closed.
- [ ] A scans their Target → Target is dead for good, no Returned button.
- [ ] The account removed in line 55 claims an entry mid-Round → told they are in from the next Round.
- [ ] Safe period starts → nobody has a Target, scans refused.
- [ ] Final arena starts → no Targets; a GM records deaths; no Kills are counted.
- [ ] GM confirms the winner → Round ends with the last player alive as winner.

## 5. Cloud Run

On the deployed service, not localhost.

- [ ] Send Start to the bot after it has sat idle → reply within a few seconds.
- [ ] Start a Round and touch nothing for three Rotations → all three fire on time.
- [ ] With test accounts only, never with real players: redeploy mid-Round → the next Rotation fires at the original time, no missed or doubled Target messages, the board reconnects by itself, all Kills still there.
- [ ] Check the instance count during a Round → always exactly one.
- [ ] Send 50 Target messages with photos in one burst (a test script is fine) → photos go by `file_id`; all arrive within a few seconds.
- [ ] Open the admin panel on the HQ laptop → the passcode works on the real URL.
- [ ] On a phone over mobile data, open the Registration desk page and Take photo → the photo is saved.
- [ ] Start a Round at 5-minute Rotations and touch nothing for three Rotations → each fires on time.
- [ ] Add a spare entry; on its desk page press No Telegram? and scan the QR code with a phone on mobile data → an `https://` page asks "Is this you?"; Yes, that's me → "Waiting for the next Round"; the desk page says "Joined on the Portal". Do the same with a second spare entry, so an iPhone and an Android are both joined.
- [ ] Leave the Portal page open on the iPhone and on the Android, untouched for longer than the phone's lock time → the screen stays on.
- [ ] Only if nobody real has joined, or they have been told: start a short test Round → each phone scans the other's code with its camera app, and each Kill is recorded.
- [ ] Remove each spare player → their page says "You're signed out. See HQ for a new link."

## 6. Portal

On localhost, with one iPhone and one Android. The steps in full are in [the two-phone check](../web-portal/issues/08-two-phone-check.md). Two entries, Ana and Ben, each with a photo.

- [ ] Ana's desk page (if you see Show join link, press it first): No Telegram? → another QR code; scan it with the iPhone's camera app → "Is this you?" with Ana's name and photo; Yes, that's me → the game screen with the welcome message; the desk page says "Joined on the Portal"; the Roster's Account column says "Portal".
- [ ] Ben's desk page (if you see Show join link, press it first): No Telegram?, scanned with the Android; This isn't me → told to show the screen to the GM, and the desk page still shows Ben not joined. Scan again, Yes, that's me → joined.
- [ ] Ana's desk page: Show sign-in link, scanned with the iPhone → straight to the game screen, no question; the Roster still has one Ana.
- [ ] Portal to Portal, iPhone scans: start a Deathmatch; Ben taps Show my code on the Android; scan it with the iPhone's camera app → it opens in the browser Ana joined in, still signed in, and the Kill is recorded with no further tap; the Android says "Down: report to HQ".
- [ ] Portal to Portal, Android scans: bring Ben back; the Android's camera app scans Ana's code → it opens in the browser Ben joined in, still signed in, and the Kill is recorded.
- [ ] In a dark room with the code's phone at its lowest brightness, scan in each direction → under 30 seconds from the tap on Show my code to the Kill.
- [ ] Look beside Pause → "2 Portal players won't be buzzed: whistle". Press Pause → it acts at once with no question; both phones show the Pause and no Target. Resume → new Targets.
- [ ] Send a Broadcast → the confirm step shows the same reminder; the text appears in both phones' messages.
- [ ] Lock both phones for 10 minutes, then go back to the page → within a few seconds the present Target and the missed messages show; one more scan works, still signed in.
- [ ] Stop the service → both pages keep the last view and say "Connection lost. This may be out of date." Start it → the note goes by itself, and both are still signed in.
- [ ] Ask again on Ben → the panel asks "Cancel Ben's Portal link? They will need to scan a new one."; confirm → the Android's page says "You're signed out. See HQ for a new link."
- [ ] Join Ben on Telegram on the Android (on the desk page, if you see Show join link, press it first) and start a new Round. Portal to Telegram: the iPhone scans Ben's code → the Kill shows on the page, and Ben gets the death message in Telegram.
- [ ] Telegram to Portal: bring Ben back; the Android scans Ana's code → Telegram opens; Start → the Kill arrives in Telegram; the iPhone says "Down: report to HQ".
- [ ] Bring Ana back. Scan Ben's code with a phone that is not signed in → "This browser isn't signed in. If they're your Target, take them to HQ." with Open in Telegram; no death on the panel.
