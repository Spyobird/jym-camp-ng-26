# Changelog

Notable changes to the Night Game. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Terms are defined in [GLOSSARY.md](GLOSSARY.md). Newest first.

## Unreleased

### Added

- Portal security: joining replaces the personal link, so another phone that opened it is signed out; one code or scan request at a time for each player, so a burst cannot hold up the game (web-portal ticket 02).
- Portal players on the admin panel: an Account column, their own Ask again question, and a reminder to whistle beside Pause and in the Broadcast confirm step (web-portal ticket 06).
- Runbook, night-game spec and test checklist for the Portal, with the runbook corrected after the deploy review: whole-database deletion after camp, service-level scaling, deploys from a clean checkout, and changing the passcode (web-portal ticket 07).
- Scanning on the Portal: a Portal Hitman's scan records the Kill as the page opens, with Try again when it does not get through and Open in Telegram when the browser is not signed in (web-portal ticket 05).
- Show my code on the Portal, full screen for 2 minutes; every code now carries the link that suits its Hitman, the bot's or the Portal's (web-portal ticket 04).
- Game screen on the Portal: status, countdown, Target with photo, Kills and the bot's messages, updated every 3 seconds (web-portal ticket 03).
- Joining on the Portal: a personal link shown as a QR code at the registration desk, which joins a player without Telegram and signs them back in (web-portal ticket 02).
- Portal players in the engine, the stores and message delivery: a player without Telegram is in the same ring, with their messages stored for the Portal, with ADR 0007 (web-portal ticket 01).
- Bonus Kills: a GM awards a player Kills from their row on the admin panel, counted everywhere Kills count, with ADR 0006 (ticket 52).
- Broadcast: a GM's message from the admin panel to every player on the Roster, in any state (ticket 51).
- Rotation length as a Round setting on the setup form, in both modes: 1 to 15 minutes, 5 by default, remembered per mode and fixed for the Round (ticket 49).
- Top ring in Deathmatch: the players with the most Kills hunt each other, with ADR 0005 (ticket 49).
- A permanent Show my code button below the text box (ticket 50).
- Devcontainer with Node 24, the Firestore emulator, Docker and Claude Code.
- Runbook for the registration-day deploy and for deleting photos after camp (ticket 48).
- Target photos: a Hitman gets a photo with their Target (ticket 47).
- Join link at the registration desk (ticket 46).
- Join by claiming a Namelist entry (ticket 45).
- Registration desk page and registration photos (ticket 44).
- Namelist on the admin panel: CSV import, Add entry, Edit name (ticket 43).
- Test checklist for the Namelist and photos (ticket 42).
- Spec and ADRs 0003 and 0004: Roster from the Namelist with a registration photo; photos stored in Firestore.
- Final arena (tickets 37, 38): triggers and the Safe period.
- Webhook transport, Dockerfile and deploy runbook (ticket 40, local half).
- Battle Royale Zones: warnings, closures, Close early, Hold (ticket 36).
- Battle Royale Round (ticket 35).
- Change puller, Revive, Returned (ticket 29).
- HQ entry, Pause and Resume, late joiners and Remove, Target re-send (tickets 28, 31, 32, 39).
- Death by scan, Wrap-up and Confirm result (tickets 27, 30).
- Rotation driver, TV board and Show my code (tickets 24, 25, 26).
- Deathmatch Round start: runCommand, send queue, Rotation zero Targets (ticket 23).
- Rename and Ask again (ticket 22).
- Join flow and Roster on the admin panel (ticket 21).
- Rotation clock, phase transitions and control availability (ticket 20).
- Ring engine: reshuffle, repair, assignment history (ticket 19).
- Walking skeleton: Hono service, grammY bot, admin and board shells (ticket 18).
- Night Game spec, implementation tickets, wayfinder map and test checklist.
- Glossary and ring-repair ADRs 0001 and 0002.
- Agent instructions and the local issue tracker doc.

### Changed

- Revive and Undo Returned ask for a confirm tap (ticket 55).
- The bot's messages take the revised Handler voice, addressing each player as "47" and naming the agency the ICA (ticket 50).
- Start refuses a Deathmatch time limit that is not longer than the Rotation length (ticket 49).
- The Round start messages, the Zone warning and the ceasefire name the Round's Rotation length instead of "5 minutes" (ticket 49).
- Test checklist lines on waiting for Rotations speak in Rotations, not minutes; one line added for a Round at 5-minute Rotations (ticket 49).
- A Kill by scan is sent as two messages (ticket 47).
- Ask again becomes a Remove (ticket 45).
- Name search needs 3 characters.
- Send queue simplified.
- Test checklist simplified into a run-through.

### Fixed

- Every Target is delivered, and quickly: sends no longer wait for each other's replies, a hung check no longer holds the queue, a Rotation whose instance died is sent by the next one, and a command whose commit reply was lost is not applied twice (ticket 53).
- Scans and GM actions at the same moment no longer slow each other down: commands run one after another (ticket 53).
- A scan or code request that fails is answered with "Try again" (ticket 53).
- A slow Telegram no longer delays the panel and the board at boot, and a bot handler that fails late no longer stops the service (ticket 53).
- Logs no longer hold the bot token or Target names, and login refuses a body over 1 KB (ticket 53).
- Name search finds a name by any of its words with accents, punctuation and apostrophe style ignored, takes short Chinese names, and answers Already claimed for a taken whole name; the admin panel's searches compare the same way, and composed and decomposed accents are one name (ticket 56).
- Scans: a dead player is sent nothing on a refused scan, a second Start tap on a good Kill says it is already on the record, a code made before its owner's death is refused, and a removed Hitman no longer scores (ticket 54).
- "Not your Target" tells both phones that a pull made before the new Target goes to HQ (ticket 54).
- Revive promises a Target only when the next Rotation will deal one, and Resume into a Safe period repeats the Safe period message (ticket 54).
- A Safe period that starts late after an outage still lasts one full Rotation (ticket 54).
- Battle Royale: Start needs three players and refuses a Final arena trigger number at or above the Roster count, Remove and Ask again are refused on the last one standing in Wrap-up, and Undo Start Final arena works while Paused (ticket 54).
- Older iPhones: the admin panel and the Registration desk open before iOS 16, Show my code works before iOS 15.4, and the panel's phone layout applies before iOS 16.4. A failed Edit name on the Namelist shows in its form (ticket 55).
- Admin panel: a repeat press of any control counts once, and Start Round locks its fields while confirming (ticket 55).
- Admin panel: a lost connection is shown, also at sign-in, and a failed Enter death or Change puller keeps its form open with the error (ticket 55).
- Admin panel: a new search in "Who pulled them?" clears the pick, and Battle Royale setup no longer shows Deathmatch values (ticket 55).
- Registration desk: a slow photo save no longer wipes the next person's photo, a failed one is reported by name, and a QR code that does not load has a Retry (ticket 55).
- HQ desk: no sideways scrolling on a phone (ticket 55).
- HQ desk: failed actions stay in a list, with the player and the action, until a GM closes them (ticket 55).
- Boot no longer waits on Telegram; photo reads time out; text fallbacks when a photo cannot be sent.
- The bot waits for the cache at boot; bulk claim flags are capped.
- CSV import review fixes.
- Send queue re-arms the re-send after a failed Game read and ignores a stale read.
- Webhook error handling.
- Sign out only on a 401; private chats only; boot survives a `setMyCommands` failure.
