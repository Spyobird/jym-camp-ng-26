# Deploy the new version with the Portal (manual)

Type: task
Status: open
Blocked by: 08

## Goal

Manual (HITL). The new version replaces the deployed one, the bot still answers, and an iPhone and an Android have joined and stayed awake over HTTPS, and scanned each other if a test Round was allowed. Done by the owner of the Google Cloud project. An agent never deploys, and never touches the deployed service, its database or its bot.

## Scope

Rules are in [the Portal spec](../spec.md), Release. The commands are in **the runbook**: [ticket 40](../../night-game/issues/40-cloud-run-deploy.md), under Comments. Use them as written there. The game is not live, but the deployed service may hold real names, photos and joined players. No data is migrated.

### 1. Before the deploy

- [ ] [Ticket 08](08-two-phone-check.md) is resolved, with no open ticket marked "must be fixed before release".
- [ ] **Photo consent**: the organisers have said it covers a camper's photo on a web page, where saving cannot be blocked. Write who and when here. If the answer is no, or there is none, stop.
- [ ] The deployed panel's Round bar shows No Round. A Round in Wrap-up is still running: confirm its result first.
- [ ] Nobody's computer is running the service with the real bot token.
- [ ] The commit that passed ticket 08 (written in its Answer; `COMMIT` below) has passed CI. CI does not run on this branch by itself, so:
  - Push that commit, and nothing newer: `git push origin COMMIT:refs/heads/web-portal`. If it is refused because GitHub has newer commits, stop and ask.
  - Open a pull request from `web-portal` into `night-game-build`, on GitHub or with `gh pr create --base night-game-build --head web-portal`.
  - Wait until `gh run list --commit COMMIT` shows CI, completed, success. If it fails, stop: the fix is a new commit, and ticket 08 is repeated for what it changed.
- [ ] Write down the number of players on the Roster and of Namelist entries, and the name of the revision serving now (console: Cloud Run, night-game, Revision history tab).

### 2. Deploy

- [ ] Deploy that commit with the runbook, in this order: step 0 (on a Mac), step 6a with the same `COMMIT`, the command under "Later code changes", then step 6c. Never deploy from the repo folder itself.
- [ ] The new revision serves 100% of traffic, and the maximum number of instances is still one.
- [ ] The logs show `Bot webhook registered at <address>/telegram`, and no repeated errors. `<address>` is the `https://` address the GMs use, with no `/` at the end. If the line is missing, do the runbook's step 7.

### 3. Check Telegram and the panel

- [ ] The admin panel opens with the usual passcode, with the same numbers as in part 1. The TV board loads at `/board`.
- [ ] Send `/start` to the real bot from a staff member's Telegram account that is not on the Roster → it answers within a few seconds. Do not type a camper's name: it could claim or flag their entry.
- [ ] The Registration desk page shows a Telegram join link for an entry that has not joined.

### 4. Check the Portal

Use an iPhone and an Android on **mobile data**, not Wi-Fi.

- [ ] On the panel, add the entries `Portal Test 1` and `Portal Test 2`. They stay on the Namelist afterwards, since the panel has no delete.
- [ ] On the desk page of Portal Test 1 press **No Telegram?** and scan the QR code with the iPhone's Camera app → an `https://` page, "Is this you?". Tap **Yes, that's me** → "Waiting for the next Round". The desk page says "Joined on the Portal". Do the same with Portal Test 2 on the Android.
- [ ] On each phone close the tab, open the same browser, and go to `<PUBLIC_BASE_URL>/play` → still signed in. This checks the secure cookie, which ticket 08 could not.
- [ ] **The screen stays awake.** On each phone turn off battery saving, set the screen to lock after 30 seconds, open the game screen, and do not touch it for 2 minutes → it stays on. Switch to another app and back, and wait 2 minutes more → it still stays on. Put the settings back. If it locks, write down the phone and browser and file a ticket. It does not stop the release: tell those players to lengthen their screen timeout.
- [ ] **A scan over HTTPS, in a test Round.** First look at the panel's Roster: a Round puts everyone on it into play and messages them. Go on only if nobody real has joined, or they have been told. Otherwise skip this line and write down that a scan is not checked on the deployed service.
  - Set the minimum number of instances to one with the runbook's command: the clock runs only while the service is up.
  - Start a Deathmatch, 120 minutes, Rotation length 2 minutes.
  - One phone taps **Show my code** and the other scans it with its camera app → the Kill is recorded with no further tap. With others in the ring this needs one test player to have the other as Target. Each Pause and Resume draws again, but messages everyone: with more than two or three others, End the Round and skip this line.
  - Press **Returned** on the dead player, then Pause and Resume, and scan the other way round → the same.
  - End Round now, then Confirm result. The TV board shows this result until the next Start. The next Start form keeps this test's 120 minutes and 2-minute Rotations: tell the GMs to set the real ones before the first real Round.
- [ ] Press **Remove** on both test players and confirm → each phone says "You're signed out. See HQ for a new link." The Roster count is as in part 1.

### 5. After

- [ ] If the service was first deployed with `--min-instances` and `--max-instances`, first run the runbook's "Once only" command. Then set the minimum number of instances by the runbook's table "Which minimum applies when".
- [ ] Close the Portal page on both phones, and every panel and board tab: a page left open on screen keeps the service running, and costs money.
- [ ] Tell the GMs, and show them the runbook's Portal section.

**If something is badly wrong**: go back to the previous revision (the runbook's Portal section, Rollback) and file a ticket in `.scratch/web-portal/issues/`. The Portal page is gone until the fix is deployed.

## Not in scope

- Joining real campers on the Portal: the runbook's Portal section.
- Fixing a failure: its own ticket.
- After-camp deletion: [ticket 48](../../night-game/issues/48-registration-day-and-after-camp.md) and the runbook's After camp section.

## Spec sections

In [the Portal spec](../spec.md): Personal link; Scanning; Release; Testing (phone list 4); Open questions 1.

## Acceptance

- [ ] Every line of part 1 was true before the deploy, with who confirmed consent and when.
- [ ] Parts 2 and 3 passed.
- [ ] An iPhone and an Android joined over HTTPS, and both test players were removed.
- [ ] The wake-lock result is recorded for each phone.
- [ ] The scan result is recorded for each phone, or why the test Round was skipped.
- [ ] The Portal lines at the end of section 5 of [the test checklist](../../night-game/test-checklist.md) are ticked or annotated.
- [ ] `## Answer` here has the date, the commit, the revision, the phones and any failure tickets.

## Open questions

- **Photo consent** (organisers; Portal spec, Open questions 1): blocks the deploy.
