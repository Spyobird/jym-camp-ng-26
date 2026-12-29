# Two-phone check, local (manual)

Type: task
Status: open
Blocked by: 07

## Goal

Manual (HITL). One person, with one iPhone and one Android, plays the Portal against a practice copy of the system on a computer, and records what works. It answers whether each kind of phone can join and scan, which nobody has tested. A coding agent does not run it.

## Scope

Rules are in [the Portal spec](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). Do the parts in order and tick each step.

> **Never use the real bot token here.** A copy on this computer with the real token takes the bot away from the deployed service. If it happens: stop it (Ctrl+C), then restart the deployed service with the command in the Operator notes of [the runbook](../../night-game/issues/40-cloud-run-deploy.md).

**You need**
- A Mac with this repo, Node 24 or newer, and Docker Desktop running.
- One iPhone and one Android, each with Telegram signed in to its own account, on the **same Wi-Fi** as the computer. Guest Wi-Fi often stops devices seeing each other; a phone hotspot works.
- A third phone of any kind for one step (E4), such as the GM's own, on the same Wi-Fi.
- Two test photos. Do not use campers' photos.

**Write down first**: the date, the output of `git rev-parse --short HEAD`, and for each phone the model, system version, default browser, camera app and Telegram version.

### A. Set up the computer

Type the commands in Terminal, in the repo folder.

- [ ] **A1.** `node -v` → `v24` or higher. Then `npm ci` → ends without an error.
- [ ] **A2.** Move the existing settings, which may hold the real token, out of the repo. First `ls ~/night-game-real.env`:
  - "No such file" → `mv -n .env ~/night-game-real.env`. If that also says "No such file", there were no settings to save; go on.
  - It prints the name → the real settings are already saved from an earlier run. Leave that file alone, and move the present `.env` aside under another name: `mv -n .env ~/night-game-other.env`. If `ls .env` still shows the file, that name is taken too: use a new one. Do not go on to A4 while there is a `.env` in the repo.

  Do not rename it inside the repo: only the exact name `.env` is kept out of git and out of a deploy.
- [ ] **A3.** In Telegram, open **@BotFather**, send `/newbot`, and follow it to make a throwaway bot. Keep its token and username.
- [ ] **A4.** `cp .env.example .env`
- [ ] **A5.** `ipconfig getifaddr en0` → the computer's address on the Wi-Fi, such as `192.168.1.23`. If nothing prints, read it in System Settings, Wi-Fi, Details. Below it is called `ADDRESS`.
- [ ] **A6.** `open -e .env`, set these lines, and save. Leave the rest as it is.

  ```
  BOT_TOKEN=<the throwaway bot's token>
  ADMIN_PASSCODE=<any word>
  TRANSPORT=polling
  PUBLIC_BASE_URL=http://ADDRESS:3000
  ```

  Remove the `# ` in front of `PUBLIC_BASE_URL`, and put no `/` at the end. `FIRESTORE_EMULATOR_HOST` must stay: it keeps this copy away from the deployed database.
- [ ] **A7.** Start the practice database and leave the window open:

  ```sh
  docker run --rm -p 8080:8080 gcr.io/google.com/cloudsdktool/google-cloud-cli:emulators \
    gcloud emulators firestore start --host-port=0.0.0.0:8080
  ```

  (`npm run emulator` does the same without Docker, but needs Java and Google's Firestore emulator installed.) Stop it with Ctrl+C, not by closing the window, which can leave it running. Stopping it wipes the practice data.
- [ ] **A8.** In a second Terminal window, in the repo folder: `npm run build`, then `npm start` → two lines: `Night Game on http://localhost:3000 (/admin, /board, /play)` and `Bot @<username> polling`. **Check the username is the throwaway bot's.** If not, stop and see the warning above.
- [ ] **A9.** On the computer open `http://localhost:3000/admin` and sign in → the Namelist is **empty**. If you see campers' names, press Ctrl+C at once: this is not the practice database.
- [ ] **A10.** On each phone open `http://ADDRESS:3000/board` → the TV board loads. If not, see "If something fails". Allow incoming connections if the Mac asks.

### B. Join both phones on the Portal

- [ ] **B1.** On the panel, add the entries `Ana Test` and `Ben Test`. On the Registration desk page, save a photo for each.
- [ ] **B2.** Open Ana's entry on the desk page. If you see **Show join link**, press it first. → The Telegram join link shows, with **No Telegram?**. Press it → another QR code, with a button back.
- [ ] **B3.** Scan it with the **iPhone's Camera app** and tap the link → "Is this you?" with Ana's name and photo. Once that shows, the address bar no longer has the long secret after `/play`. Write down which browser opened.
- [ ] **B4.** Tap **Yes, that's me** → the game screen, "Waiting for the next Round", with the welcome message. The desk page says "Joined on the Portal". The Roster's Account column says "Portal".
- [ ] **B5.** Do the same for Ben on the **Android**, but first tap "This isn't me" → told to show the GM; the desk still shows Ben not joined. Scan again and tap Yes → joined.
- [ ] **B6.** On Ana's desk page press **Show sign-in link** and scan it with the iPhone → straight to the game screen, no question. The Roster still has one Ana.

### C. Round 1: Portal against Portal

Start a Deathmatch: time limit 120 minutes, Rotation length 2 minutes. With two players, each is the other's Target.

To bring a dead player back between steps: press **Returned** on their row, then Pause and Resume, which starts a new Rotation at once.

- [ ] **C1.** Both phones show, within a few seconds: "In play", the countdown (the same as the TV board's), the other's photo and name, 0 Kills, and **Show my code** without scrolling.
- [ ] **C2. iPhone scans.** On the Android tap **Show my code** → the code fills a white screen with a 2-minute countdown. Scan it with the iPhone's **Camera app** and tap the link → it opens in the browser from B3, still signed in as Ana, and the Kill is recorded with no further tap: "Ben Test is down" and 1 Kill. The Android's code closes and it says "Down: report to HQ". The panel's death list says "scan".
- [ ] **C3.** Reload the iPhone page → still 1 Kill, no error.
- [ ] **C4. Android scans.** Bring Ben back. The iPhone shows its code, and the Android scans it with its own camera app → the same, the other way round. Write down whether the link opened in the browser from B5.
- [ ] **C5. In the dark.** In a dark room with the code's phone at its lowest brightness, scan three times in each direction, bringing the dead player back each time. Write down the seconds from the tap on Show my code to the Kill. Pass: every one under 30 seconds.
- [ ] **C6.** Beside **Pause** the panel says "2 Portal players won't be buzzed: whistle". Press Pause → it acts at once, with no question. Within a few seconds both phones show PAUSED and no Target. Resume → new Targets.
- [ ] **C7.** Send a Broadcast → the confirm step shows the same reminder; the text appears highlighted in both phones' messages, and the highlight goes after a minute.
- [ ] **C8. In the background.** On both phones go to the Home Screen, lock the phone, and leave it for **10 minutes**. Unlock and return to the browser → within a few seconds the page shows the present Target and the messages it missed, and no old Target stays on screen. Then do one more scan → still signed in.
- [ ] **C9.** In the second Terminal window press Ctrl+C → both phones keep the last view and say "Connection lost. This may be out of date." Run `npm start` → the note goes by itself and both are still signed in.
- [ ] **C10.** End Round now, then Confirm result → both phones show the result, then "Waiting for the next Round".

### D. Change Ben to Telegram

- [ ] **D1.** Press **Ask again** on Ben → it asks "Cancel Ben Test's Portal link? They will need to scan a new one." Confirm → the Android page says "You're signed out. See HQ for a new link."
- [ ] **D2.** On Ben's desk page show the **Telegram** join link (if you see **Show join link**, press it first), scan it with the Android and tap Start → the throwaway bot welcomes Ben; the Account column shows the Telegram name.

### E. Round 2: Portal iPhone, Telegram Android

Start a Deathmatch with the same settings.

- [ ] **E1. Portal kills Telegram.** The Android taps Show my code in Telegram; the iPhone scans → the Kill is recorded on the page; the Android gets the death message in Telegram.
- [ ] **E2. Telegram kills Portal.** Bring Ben back. The iPhone shows its code; the Android scans → **Telegram** opens; tap Start → the Kill arrives in Telegram; the iPhone says "Down: report to HQ".
- [ ] **E3.** Look back at the Android's Telegram chat → each Target message had the photo and the Show my code button, as before the Portal.
- [ ] **E4.** Bring Ana back. The Android shows its code; scan it with the **third phone** → "This browser isn't signed in…" with **Open in Telegram**, and no death on the panel. Within the 2 minutes scan the same code with the iPhone → the Kill is recorded.
- [ ] **E5.** End the Round and confirm the result.

### F. Round 3: the phones swapped

- [ ] **F1.** Ask again on Ana, then join Ana on the iPhone by the Telegram join link. Ask again on Ben → the Android's Telegram gets the Ask again message; join Ben on the Android by **No Telegram?**. On each desk page, if you see **Show join link**, press it first.
- [ ] **F2.** Start a Deathmatch. The Android (Portal) scans the iPhone (Telegram), then after bringing Ana back the iPhone scans the Android → both Kills recorded, as in E1 and E2.
- [ ] **F3.** End the Round and confirm the result.

### G. Read the page's wording

The bot's messages are settled. The words the page adds are drafts, for the **user** to approve. Read each on a phone and write "ok" or the new wording under `## Answer`:

- the joining page: "Is this you?", "Yes, that's me", "This isn't me" and its line "Wrong file, then. Show this screen to the GM, 47.", "This link no longer works. See HQ."
- when joining fails: "Your link didn't get through, 47. Check your signal.", "That didn't get through, 47. Try again." and "You may be in, 47, but this phone missed the reply and is signed out. Ask the GM to show your sign-in link."
- while waiting: "One moment, 47." and "Reporting your scan, 47. Hold on."
- every status line in the table under Game screen in [the spec](../spec.md) (those not seen above can be read there)
- "Connection lost. This may be out of date." and "You're signed out. See HQ for a new link."
- the code screen, "No connection. Try again." when no code comes, and the new lines in `src/bot/messages.ts`: the code that cannot be made yet (`codeRefusedNoLink`), the scan already on the record (`killOnRecord`), and the bot's "🕶 That didn't go through, 47. Try again." (`tryAgain`)
- "That scan didn't get through" and "This browser isn't signed in. If they're your Target, take them to HQ."
- on the panel: **No Telegram?**, **Show sign-in link**, the Ask again question and the whistle reminders

### H. Put the computer back

- [ ] **H1.** Ctrl+C in both Terminal windows.
- [ ] **H2.** `mv ~/night-game-real.env .env` (if A2 found no settings to save, `rm .env` instead).
- [ ] **H3.** In @BotFather, `/deletebot` for the throwaway bot, if nobody needs it again.

### What plain HTTP can and cannot show

The practice copy is at `http://`, not `https://`. A "Not secure" mark in the browser is expected.

| Checked here | Not checked here |
| --- | --- |
| Joining, signing back in, staying signed in | **The screen staying awake**: browsers allow it only over HTTPS. The phone may lock itself here; that is not a failure. Checked in [ticket 09](09-release-to-live.md) |
| Which browser the camera app opens | The secure sign-in cookie, which is only used over HTTPS. Checked in ticket 09 |
| Every kind of Kill, dark scans, the background | The bot's webhook, mobile data, and Google's servers |

"That scan didn't get through" is not staged here, because the page has to load and then fail at once; ticket 05's check in Chrome covers it. If you happen to see it, note it.

### If something fails

Write down the step, what you saw, and a screenshot of both phones and the panel. File a ticket in `.scratch/web-portal/issues/`, numbered after the last one, and link it from the step. Carry on with the next step if you can. After a fix, repeat the failed step.

| What failed | What to do |
| --- | --- |
| A7: Docker will not start it | Start Docker Desktop. "Port is already allocated": something else uses 8080; close it |
| A8: "Missing setting" | That line of `.env` is empty or still starts with `#` |
| A10: the phone cannot open the board | Same Wi-Fi? Use the phone's hotspot for the computer; then do A5, A6 and `npm start` again, as the address changes. Check System Settings, Network, Firewall |
| **No Telegram?** shows an error instead of a QR code | `PUBLIC_BASE_URL` is missing. Fix `.env`, Ctrl+C, `npm start` |
| The personal link does not open on the phone | The address in `PUBLIC_BASE_URL` is old or wrong. The same fix |
| B3, C2, C4 or F2: the camera app opens a different browser, or one that is not signed in | Try once with the phone's default browser set to the one from joining. If it still fails, this kind of phone **joins on Telegram or plays through HQ entry** (Portal spec, Testing). Write that in the runbook's Portal section. It does not stop the release |
| C5: slower than 30 seconds, or not read at all | Try at half brightness and note it. File a ticket: the code may be too dense |
| C8: old Target still shown, or signed out | File a ticket. It must be fixed before release |
| A Kill missing, counted twice, or given to the wrong player | File a ticket. It must be fixed before release |
| E2, E3 or F2: anything wrong on the **Telegram** side | File a ticket. It must be fixed before release: it would hurt every player |
| Wording | Not a failure: write the new words in part G; one ticket changes them all |

## Not in scope

- The deployed service, the real bot and the real Namelist.
- Fixing a failure: each gets its own ticket.
- Battle Royale on the phones: the page's states for it are covered by ticket 03's tests. The night-game rehearsal ([ticket 41](../../night-game/issues/41-local-rehearsal.md)) stays as it is.

## Spec sections

In [the Portal spec](../spec.md): Personal link; Joining; Game screen; Show my code; Scanning; Admin panel; Release (Test away from the deployed system); Testing (the phone list); Open questions 2.

## Acceptance

- [ ] Every step in parts A to F and H is ticked, or has a linked failure ticket.
- [ ] Phone list 1: recorded for the iPhone and the Android, for the personal link and for a scan, with the browser's name.
- [ ] Phone list 2: Portal to Telegram, Telegram to Portal and Portal to Portal each recorded a Kill, with each phone as the Portal Hitman.
- [ ] Phone list 3: six dark scan times written down.
- [ ] Phone list 4: marked "left to ticket 09".
- [ ] Phone list 5: result after 10 minutes in the background recorded for both phones.
- [ ] The user has approved or reworded every line in part G.
- [ ] No open failure ticket is marked "must be fixed before release".
- [ ] Section 6 of [the test checklist](../../night-game/test-checklist.md) is ticked or annotated.
- [ ] `## Answer` here has the date, the commit, the phones, the times and the failure tickets.
- [ ] The repo's `.env` is the original again.
