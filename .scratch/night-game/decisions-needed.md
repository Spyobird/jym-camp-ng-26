# Decisions for you

From the review of 2026-12-29 (14 reviewers over the whole game, before the Portal). Clear bugs are being fixed in tickets 53 to 56. What is here needs you, most important first. "If you do nothing" is what happens today.

## Decide

### 1. Should strangers be able to see campers' photos in the bot?

Any Telegram user who finds the bot can type a surname, see up to eight matching names of campers who have not joined yet, and open their photos. Nothing is recorded.

- **A. Show only the name in "Is this you?" (recommended).** Joining at the desk is unchanged. A camper could more easily tap the wrong name.
- **B. Turn the name search off.** Everyone joins with a GM's QR code. The safest, and more work for the desk.
- **C. Keep photos.** Then tell the organisers that strangers can see them.

If you do nothing: C.

### 2. How strong is the admin passcode?

It protects every name and photo, and nothing limits guesses: a laptop tried about 6,800 a second in the review.

- **Recommended: use a random passcode of 20 or more characters** and save it on the GMs' phones. If the game is already deployed with a short one, change it now; that also signs everyone out.
- The service could also refuse to start with a short one. Say if you want that.

If you do nothing: a short passcode can be guessed.

### 3. Do the organisers agree to the photos?

Ask before any camper is photographed. It has to cover: other players being sent the photo, copies staying in Telegram after camp, and for the Portal, a web page from which it can be saved.

If you do nothing: the Portal's release ticket stops here.

### 4. What are the Round's numbers?

Agree them with the committee and write them down: Deathmatch time limit, Rotation length, Zones and their closing Rotations, the Final arena's trigger count and name.

If you do nothing: a GM makes them up at the first Start.

### 5. Is the Top ring on?

Deathmatch puts the 10 players with the most Kills in a ring of their own once 20 are playing. It has never been tried with real people. Try it with four accounts (size 2, split at 4), or set the size to 0 to turn it off.

If you do nothing: it is on.

### 6. May Bonus Kills decide a Deathmatch?

They count exactly like real Kills, so a side quest can win the Round.

If you do nothing: yes.

### 7. How should ties be shown?

Tied players share a place, so 16 players tied for third are all listed in the result message. Recommended: keep shared places and list at most 10 names.

If you do nothing: everyone is listed.

## Test on real phones

None of the 54 lines in [test-checklist.md](test-checklist.md) are ticked. In this order:

1. **An Android phone scans a code from a second account.** The game rests on this and it has never been tried. If it fails, Kills go through HQ entry.
2. **Lock screen**: does a Target's name or photo show in the notification?
3. **On the deployed service**: a short Round with a few people, and how long Targets take to arrive.

## Know, no decision needed

- **Do not redeploy during a Round** until ticket 53 is in.
- **After camp, delete the whole database.** Deleting only photos, names and players leaves names in the Deathmatch results.
- **Cost** is a few cents for the night, slightly over the free tier.
- **Left as they are**, all rare: one person spamming the bot can slow everyone's messages for some seconds; a restart at the wrong moment can leave one Hitman on a dead Target until the next Rotation; a Hitman waiting at HQ after Jail can still score with a code shown before they died.
