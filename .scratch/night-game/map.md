# Night Game system map

Label: wayfinder:map

## Destination

A build-ready spec for one system that runs the camp night game: a Telegram bot that sends players their Targets and timed messages, a way for HQ to register deaths, and a TV board with the Kill scoreboard and Rotation timer.

## Notes

- Domain: a live physical game for 30 to 50 players and 10 to 20 GMs at a church youth camp, end of December 2026. Game rules come from a planning committee and are still tentative.
- Every session: use the grilling and domain-modeling skills, and the vocabulary in `GLOSSARY.md`.
- Plan, don't build. No product code in this map; a cleared map hands off to a spec.
- Rule answers given in a session are provisional until the planning committee agrees; mark them so in the ticket answer.
- Python or TypeScript are both acceptable. Google Cloud is available for hosting.
- Every player has a phone with Telegram and a browser.

## Decisions so far

- [Target assignment rules](issues/01-target-assignment-rules.md): one ring reshuffled each Rotation; at a death the Kill goes to the puller and the dead player's Target passes to their current Hitman (when the system learns of a death is amended by Death entry flows); Deathmatch respawns join at the next Rotation (provisional).
- [Roster and onboarding](issues/03-roster-and-onboarding.md): players join once in the bot for the whole night; GMs are untracked and HQ works from a web admin panel behind one shared passcode; the Roster's photo is dropped by Join flow (provisional). Reversed by [ADR 0003](../../docs/adr/0003-roster-from-namelist-with-registration-photo.md): the Roster is built from an imported Namelist with a registration photo per entry, and HQ can add an entry by hand.
- [Hosting and stack](issues/04-hosting-and-stack.md): one TypeScript service on Cloud Run (bot, React admin panel and TV board) with Firestore (the photo bucket is unused while Join flow keeps the Roster photo-free), runnable on localhost; venue internet is a hard dependency. Amended by [ADR 0004](../../docs/adr/0004-photos-stored-in-firestore.md): photos live in Firestore, one document per Namelist entry, still no bucket; and the service is deployed from registration day (day 1), not only the night.
- [Death entry flows](issues/08-death-entry-flows.md): the Hitman scans a QR code on the dead player's phone, which credits the Kill and repairs the ring on the spot; HQ entry is the fallback; dead players still report to HQ for now (provisional).
- [QR scan mechanics](issues/11-qr-scan-mechanics.md): the code is a QR of a bot deep link carrying a one-use token, minted on demand and scanned with the phone's own camera; the camera-to-Telegram step is untested on real phones.
- [Battle Royale additions](issues/05-battle-royale-additions.md): an NPC is just the dead state; GM-typed Zones close on preset Rotations with a warning one Rotation ahead; a one-Rotation Safe period with no Targets leads to a Final arena where the ring stops, pulls are not Kills, and a GM records deaths and confirms the winner (provisional).
- [TV board content](issues/07-tv-board-content.md): clock-first board with a fixed Rotation timer, announcements in a reserved slot above it, top 8 Kills, count alive and Zones; it never marks the dead, names a victim or shows who hunts whom (provisional).
- [Join flow](issues/09-join-flow.md): self-join by typing a name after Start, no photo for now and no roster import; a GM fixes a bad name by hand or with "Ask again"; the Roster check before a Round is advised only (provisional). Reversed by [ADR 0003](../../docs/adr/0003-roster-from-namelist-with-registration-photo.md): players link their Telegram account to their Namelist entry by a join link at the registration desk or a name search in the bot, with a photo check; "Ask again" now unlinks.
- [Grading and matchmaking](issues/06-grading-and-matchmaking.md): no grade and no bias; the ring stays a pure random reshuffle, because not knowing your Hitman levels the game; players who cannot run are handled outside the system (provisional).
- [Outage recovery](issues/10-outage-recovery.md): the Rotation clock is computed from the stored Round start so a restart resumes on the grid; pulls during an outage count and go on a paper log at HQ, late scans are refused; a Pause is GM-called and behaves like the Safe period; a venue-link drop plays on; there is no void, only "end Round now" (provisional).
- [Real-phone scan test](issues/12-real-phone-scan-test.md): on an iPhone the camera scan opens Telegram and Start delivers the token, screenshots of the code are blocked, a scan in the dark takes about 5s, and the message date field is the time of the tap; Android was not tested and is assumed.
- [Scan refusals and code lifetime](issues/13-scan-refusals-and-code-lifetime.md): a code lives two minutes and is good only for the Hitman at mint time, even across a Rotation; only a Kill uses it up; a scan over 30 seconds old or from a dead Hitman is refused; every refusal tells both phones why and what next; no Mini App scanner unless Android fails in rehearsal (provisional).
- [Death registration at HQ](issues/02-death-registration-at-hq.md): a scanned death is complete and HQ does nothing for it; HQ entry is the fallback with no preselected puller (recent Hitmen, someone else, or no Kill); Change puller and Revive correct any death until the Round ends; first write wins; a Returned button ends a Jail spell; every dead player is assumed to report to HQ (provisional).
- [GM round controls](issues/14-gm-round-controls.md): setup is mode plus time limit (Deathmatch) or Zones, arena count and arena name (Battle Royale); every way play stops leads to a Wrap-up in which deaths can still be entered and corrected until a GM confirms the result (amends Death registration at HQ); only the Roster carries between Rounds; late joiners enter Deathmatch at the next Rotation and Battle Royale at the next Round; Remove is immediate and repairs the ring with no Kill (provisional).
- [Same and unknown names](issues/15-same-and-unknown-names.md): a Roster name is unique, an exact match is refused at join and at a GM rename, and the prompt asks for first name plus surname initial (amends Join flow); a Target stays a name only; HQ search matches as typed and shows each match's state; a rename mid-Round messages nobody (provisional). Amended by [ADR 0003](../../docs/adr/0003-roster-from-namelist-with-registration-photo.md): names come from the Namelist and are unique there, and a Target carries the registration photo.
- [Bot message voice](issues/16-bot-message-voice.md): the Handler voice with an emoji marking each kind of message; the Target's name is never the first line; a death does not name the killer; Kill messages carry the running count; a rename mid-Round messages nobody (amends GM round controls); a removed player is told (provisional). Amended by [Revised Handler voice](issues/50-revised-handler-voice.md): the Handler addresses every player as "47" and names the agency "the ICA"; wording only.
- [Rehearsal plan](issues/17-rehearsal-plan.md): no organised rehearsal; the developer runs a local dev rehearsal on localhost and owns its checklist (Android scan, restart with HQ on paper, HQ entry, Change puller, Revive, lock-screen preview, plus the Cloud Run deployment), written out in [test-checklist.md](test-checklist.md); venue internet and GM practice go untested before the night.

## Not yet specified

<!-- empty: no open tickets remain; the map is cleared and hands off to a spec -->

## Out of scope

- Freelancer side quest clues: game context only, not a deliverable.
- Jail PvP games: run by jail masters without the system.
- Night Guard enforcement of zones and of NPC shouting.
- The route a dead player walks after a scan (HQ, Jail, or neither): a ground rule for the planning committee; the system assumes every dead player reports to HQ. See [Death registration at HQ](issues/02-death-registration-at-hq.md).
