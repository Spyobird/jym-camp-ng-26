# Runbook, night-game spec and test checklist for the Portal

Type: task
Status: resolved
Blocked by: 05, 06

## Goal

The documents people follow on the day, and the night-game spec builders read, describe the system with the Portal in it. A GM can join a camper without Telegram, know when to whistle, and delete everything after camp, from the runbook alone. Docs only: no code changes.

## Scope

Rules are in [the Portal spec](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). Describe what tickets 01 to 06 built: read the code before writing a button label or a message, and quote it as built. An agent does this ticket, and never deploys, runs a command against a Google Cloud project, or touches the deployed database or bot.

### 1. The runbook

It lives in `.scratch/night-game/issues/40-cloud-run-deploy.md`, under `## Comments`. Do not edit that ticket's body. Its sections:

| Section there | Change |
| --- | --- |
| `### Runbook (run in order, from the repo root)` | Step 7's comment: `PUBLIC_BASE_URL` now also makes every Portal link, so without it nobody can join on the Portal |
| `### Operator notes` | Add a pointer to the new Portal section below |
| `### Registration-day deploy (before day 1)` | "On the day" paragraph: **No Telegram?** needs `PUBLIC_BASE_URL` (503 without it), as the join link needs the bot's username |
| `### After camp (within one week of the night)` | Edit in place, since it is run top to bottom: add `portalMessages` to the second `bulk-delete` command, to "three collections" and to the console fallback. Say the personal links' keys go with `namelist`. Last check: `photos` and `portalMessages` are both empty |

Then add a dated comment at the end of ticket 40 with one new section, `### Portal`, holding:

1. **Joining a camper without Telegram**: the desk steps; the phone's own camera app, not another QR app and not a private window; keep the page open and look at every Rotation; **Show sign-in link** for a player who lost the page or changed phone.
2. **Changing between Telegram and the Portal**: between Rounds, Ask again, then the other QR code. What it costs mid-Round.
3. **Whistle**: "stop and look at your phone", for a Pause, a Zone warning and closing, the Safe period, the Final arena and the end of play. A GM watching the TV board whistles for the events nobody presses a button for. Leave a marked blank for the signals the GMs agree (Portal spec, Open questions 3).
4. **Telegram down, service up**: Portal players play on; a code for a Telegram Hitman goes to HQ. Service down: the night-game procedure, unchanged.
5. **What goes to HQ entry**: a scan in a browser that is not signed in, "That scan didn't get through", a phone whose camera app opens another browser.
6. **Rollback**, in two lines: in the console, Cloud Run, night-game, Revisions, Manage traffic, send all traffic to the previous revision. The Portal page is gone until the fix is deployed.

Add one dated comment to `.scratch/night-game/issues/48-registration-day-and-after-camp.md`, whose steps a person follows: step 7's "No phone or Telegram" now splits (a phone with a browser joins on the Portal; no phone, as before), and step 9 also deletes `portalMessages`. Do not edit its body.

### 2. The night-game spec

In `.scratch/night-game/spec.md`, by heading. Change only what is wrong or now incomplete. State the Portal's part in a sentence and link to the Portal spec instead of copying it.

| Heading | What must change |
| --- | --- |
| Title block, Status line | "which amends this one once built": it is built |
| Overview | Players "each with a phone that has Telegram and a browser"; joining "by linking their Telegram account" (here and under Registration day); "Three surfaces"; the bot as "the only player-facing surface" |
| Domain model: Namelist, player and Roster | A claim is by "one Telegram account"; a player is an entry "together with the Telegram account"; the engine knows a player "by their Telegram account" and Kills follow the account. A Portal player's ID is `web-<entryId>` and belongs to the entry |
| Ring rules: Remove | "The player is told how to come back" and the two ways back. A Portal player gets no message, their page says they are signed out, and they come back by a new personal link. The same for Ask again |
| Pause and outages: Two kinds of failure; Pause | Add Telegram down with the service up. "A Pause sends every player a message": a Portal player sees it only on an open page, so GMs whistle |
| The Telegram bot (introduction) | "The bot is how players join the Roster, receive their Targets…": players on Telegram |
| Join flow: introduction | "There are two ways", "Both ways begin with Start" and "There is no web join page". There is still no room code and no name search on the web |
| Join flow: Registration desk and the join link; Joined confirmation | The **No Telegram?** path; "Is this you?" before a Portal claim; the reply stored as the first Portal message |
| Join flow: Wrong links; Ask again; Removed players and coming back | The holder, or the refused claimant, may be a Portal player. Ask again cancels the personal link instead of messaging. Kills "stay with" the account: for a Portal player, with the entry |
| Commands and buttons: What the bot offers | It is the bot's interface only; link the Portal's Game screen |
| Message catalogue: Delivery rules | The re-send rule and `targetSentRotation` skip Portal players; the button below the text box, `protect_content` and `file_id` are Telegram only; how a Portal player gets messages |
| Message catalogue: Joining and the Roster | Ask again and Removed from the Roster are not sent to a Portal player |
| Message catalogue: Scan refusals; Show my code refusals | The line for a repeated Portal scan that is already recorded; the refusal when a Telegram link is needed and the bot's username is not known yet, worded as built |
| Death by scan: Overview; Steps 1 to 3 | One link format becomes two, chosen by the mint-time Hitman; a Portal owner gets the code on the page, not by `sendPhoto`; a Portal Hitman's scan records as the page opens, with no Start |
| Death by scan: Step 4; When a scan cannot happen | On the Portal "Scan arrived late" cannot happen, and a repeat by the same Hitman is answered as the Kill already recorded. Add the Portal cases that go to HQ |
| Token and code rules: Join links; What uses it up; The 30-second scan-age rule | The personal link **is** secret, unlike the join link; "any later Start on it gets Code expired or used" is true on Telegram only; the rule's clock on the Portal |
| Known device facts and limits | "Every player is assumed to have Telegram". Add the Portal's phone facts as "not tested" until ticket 08 |
| Telegram platform constraints | "Every Roster player has started it"; Bursts count Telegram players only |
| Admin panel: Screen layout; Namelist and Roster management; Registration desk | The Account column and "Portal"; "Joined on the Portal"; the personal link and **Show sign-in link** |
| Admin panel: Control availability; Pause and Resume; Broadcast | The whistle reminder, a line beside Pause and one in the Broadcast confirm step. Pause still has no confirm tap: its row in the table does not change. A Broadcast goes to Portal players' pages, not only "through the send queue" |
| Architecture: One service; Web pages | The process also holds the Portal; "Two entry points" becomes three; "Both pages poll"; the Portal's own photo route beside the passcode-guarded one |
| Architecture: Message sending | "Messages go through one in-process send queue": Telegram players' only. Name the Portal message store |
| Architecture: Proposed data model | `namelist`: new `portalKey`, and `claimedBy` may be a Portal player's ID. `players/{telegramUserId}` and `participants/{telegramUserId}`: the ID may be `web-<entryId>`. `chatId` null marks a Portal player; `telegramName`, `username`. No delivery is recorded in their `targetSentRotation`. New `portalMessages/{playerId}` |
| Architecture: Configuration and secrets | Public base URL also makes Portal links, on localhost too |
| Live updates | The Portal's poll, only while the page is visible; the listener on `portalMessages` |
| Operations on the night: Hard dependencies; Registration day; Before each Round; Service outage procedure | "players' phones need Telegram"; "A person without their phone or Telegram"; Telegram names in the Roster check (a Portal player has none); re-sent Targets are Telegram's. Add the whistle |
| Operations on the night: Photos and privacy | Consent must cover a photo on a web page, where saving cannot be blocked; `protect_content` is Telegram's; **After camp** also deletes `portalMessages` |
| Testing and rehearsal: Local dev rehearsal | Point to ticket 08 and the checklist's new section |
| Open questions: Admin panel 15; Namelist and photos 1, 2, 3 and 12 | 15 and 2 speak of a Telegram account only; 1 now includes the web page; 3's Ask again; 12's collections |

Game rules, the clock, the ring and the TV board sections do not change. If another passage is wrong, fix it the same way and name it in a comment here. If one contradicts the Portal spec on a rule, stop and report it.

### 3. The test checklist

In `.scratch/night-game/test-checklist.md`, keeping its form (one line: do this → expect this):

- **Needs** line: for section 6, one iPhone and one Android with a browser.
- No existing line becomes wrong: with no Portal player the panel adds nothing. Leave sections 1 to 4 as they are, and add only at the end of section 5, because tickets 33, 40 and 41 cite lines by number.
- End of **section 5**, on the deployed service: a spare entry joins on a phone over mobile data; the screen stays awake on an iPhone and an Android; in a test Round (only if nobody real has joined, or they have been told) each phone's scan of the other records the Kill; Remove signs the page out.
- New **section 6, Portal**, in the order of [ticket 08](08-two-phone-check.md): join, "This isn't me", sign back in; the scan opening in the signed-in browser, on each phone; Kills Portal to Portal, Portal to Telegram and Telegram to Portal; the dark, dimmed screen; the reminder beside Pause and in the Broadcast confirm step; 10 minutes in the background; connection lost; a scan not signed in; Ask again signing the page out.

## Not in scope

- Any code, page wording or test, and `.env.example` (ticket 02).
- Running the checks: [two-phone check](08-two-phone-check.md). Deploying: [deploy the new version](09-release-to-live.md).
- Settling the open questions on consent and whistle signals: people do.

## Spec sections

In [the Portal spec](../spec.md): Identity and data; Personal link; Joining; Messages; Game screen (Photos); Show my code; Scanning; Admin panel; Operations; Release; Testing.

## Acceptance

- [x] Ticket 40's After camp commands and console route name `portalMessages`, and its body above `## Comments` is unchanged.
- [x] Ticket 40 has a `### Portal` section with the six items above.
- [x] Ticket 48 has the dated comment, and its body is unchanged.
- [x] Every row of the night-game spec table above is done, or a comment here says why not.
- [x] Searching the night-game spec for "Telegram account", "every player", "only player-facing", "no web join page" and "Two entry points" finds no sentence that is false for a Portal player.
- [x] The test checklist has section 6, with a line for each item listed above, and every line that was there before has the same line number.
- [x] Every button label and message quoted matches the code.
- [x] CHANGELOG line under Unreleased.
- [x] Existing tests still pass (`npm test`).

## Comments

- 2026-12-29, built. Documents only; no command was run against a Google Cloud project.
  - **Ticket 40**: the runbook edits this ticket lists, and the `### Portal` section. **Ticket 48**: the dated comment. **Night-game spec**: every row of the table above. **Test checklist**: four lines at the end of section 5, and section 6.
  - **From the deploy review of 2026-12-29**, also fixed in ticket 40's runbook:
    - After camp deletes the whole database (Deathmatch results under `rounds` hold names), the service, the logs, and the photos kept in GMs' browsers. Deleting by collection stays as the second choice; it names `portalMessages`, as this ticket asks, and every other collection.
    - `--min` and `--max` replace `--min-instances` and `--max-instances`, with one command for a service first deployed with the old flags. Google can briefly run a second instance.
    - Deploys run from a clean copy (`git worktree`) of a commit that passed CI.
    - The burst commands start with `FIRESTORE_EMULATOR_HOST=`.
    - A random passcode of 24 characters, how to change it, and `roles/run.builder`.
    - Where a wrong bot token or webhook secret shows. No redeploy during a Round.
  - **Found while checking**: a Mac's Terminal (zsh) does not accept `# notes` after a typed command, so several runbook lines would have failed; step 0 fixes that. After a rollback, the fixed version needs `update-traffic --to-latest`.
  - **Other passages changed**: checklist line 35 expected a count alive in Deathmatch, which the board shows only in Battle Royale (`src/engine/board.ts`), and spec Open questions, Admin panel 6, now says so; the spec no longer says the checklist predates the Namelist; spec Deployment said a redeploy mid-Round is safe; a stray empty table under Joining and the Roster is gone; ADR 0004 is accepted; `.gitignore` covers `*.csv` (none is tracked).
  - **Commands checked** with `gcloud --help` (577.0.0): every command and flag in the runbook exists. Checked in Google's current documentation: service-level scaling and brief extra instances, `roles/run.builder`, secrets read when an instance starts, rollback, deleting the database. Checked by running: the empty `FIRESTORE_EMULATOR_HOST=` wins over `.env`. **Not checked**: what any command does on a real project; that `run.googleapis.com/stdout`, `stderr` and `requests` are all the logs there are (the step lists them first); the `Scaling:` line of `run services describe` (from Google's documentation); phone and console menu names.
  - **Ticket 06 was not built here**, so the Account column, the Ask again question and the whistle reminders are quoted from its ticket. All other labels and messages were compared with the code. Ticket 53 may reword the log lines `getMe failed`, `setWebhook failed` and `Bot webhook registered at`: check the runbook's table after it.
  - **For people to fill in**: the whistle signals and the phones that cannot scan, both marked in the Portal section.
  - `npm test` passes: 426 tests, with 22 skipped that need the Firestore emulator.
- 2026-12-29, after a review that carried the instructions out:
  - The four places quoted from ticket 06 (the Account column, the Ask again question, the whistle reminders beside Pause and in Broadcast) match the built panel, and the log lines the runbook quotes are unchanged by ticket 53. The open box is ticked.
  - Joining now replaces the personal link's key: the runbook and the night-game spec say that only **Show sign-in link** signs a player back in, and what to do when a phone misses the reply.
  - Runbook: a project check before After camp, where a chat ID comes from, Show join link, Battle Royale when changing between Telegram and the Portal, the Revision history tab, checklist line numbers.
  - Tickets 08 and 09: saving the real settings twice no longer overwrites them; the deploy is of a commit that passed CI in a pull request, from a clean copy. Ticket 48: step 3 before step 2. The checklist needs four Telegram accounts and keeps its line numbers. `decisions-needed.md` is up to date.
