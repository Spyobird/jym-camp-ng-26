# Night Game test checklist

Drawn from the decisions on the [map](map.md) on 2026-12-08, as the checklist for [Rehearsal plan](issues/17-rehearsal-plan.md). Tick each line against the ticket it comes from.

## 1. Android phones

Run this first: if the camera scan fails, the fallback is the Mini App scanner, which is new build work. Sources: [Real-phone scan test](issues/12-real-phone-scan-test.md), [Scan refusals and code lifetime](issues/13-scan-refusals-and-code-lifetime.md), [Bot message voice](issues/16-bot-message-voice.md).

- [ ] Camera scan: the stock camera reads the QR code, opens Telegram, and Start delivers the token to the bot.
- [ ] Two makes if possible (Samsung, Xiaomi, Pixel): stock camera apps differ, and some need Google Lens or a tap on a small link chip.
- [ ] Scan in the dark at a dimmed screen, timed. The iPhone took about 5 seconds; a scan more than 30 seconds old is refused.
- [ ] Screenshot of the code: blocked on iPhone, check Android.
- [ ] The message date is the time of the tap (the 30-second rule depends on it).
- [ ] Lock-screen preview of a Target message does not show the name. If it does, try spoiler formatting on the name. Check on an iPhone too.

## 2. Cloud Run

Sources: [Hosting and stack](issues/04-hosting-and-stack.md), [Outage recovery](issues/10-outage-recovery.md).

- [ ] Restart mid-Round (redeploy or kill the instance): the Rotation clock resumes on the original five-minute grid from the stored Round start, with no missed or doubled Target messages. HQ keeps a paper log meanwhile.
- [ ] Clock while idle: a Round runs with nobody touching the panel and Rotations still fire on time. Needs one always-on instance with CPU always allocated, since Cloud Run can throttle CPU outside requests.
- [ ] Single instance: it never scales to two, which would double every Rotation.
- [ ] Bot connection: Telegram updates reach the deployed service and replies come back at normal speed, including after a cold start.
- [ ] Rotation burst: 50 Target messages sent at once all arrive within a few seconds, without hitting Telegram's rate limit.
- [ ] TV board stays live for a full Round length and reconnects by itself after the restart.
- [ ] Admin panel: shared passcode works on the real URL from the HQ laptop, with two GMs entering at once (first write wins).
- [ ] Firestore: the deployed service account can read and write, and state survives the restart.

## 3. Game logic

Mostly cheaper as automated tests on the ring and Round logic than as phone drills.

### Ring and Rotations

Source: [Target assignment rules](issues/01-target-assignment-rules.md).

- [ ] Every living player has exactly one Target and one Hitman, and nobody targets themselves.
- [ ] A Rotation reshuffles the ring, including with only 2 or 3 players alive.
- [ ] A Kill by scan credits the Hitman, passes the dead player's Target to them, and shows the right running count.
- [ ] Two players who are each other's Target, and one dies.

### Scan refusals

Source: [Scan refusals and code lifetime](issues/13-scan-refusals-and-code-lifetime.md).

- [ ] Refused: after two minutes.
- [ ] Refused: scanned by anyone but the Hitman at mint time.
- [ ] Refused: after a Rotation has changed the Hitman.
- [ ] Refused: the scan is over 30 seconds old.
- [ ] Refused: the Hitman is dead.
- [ ] Only a Kill uses a code up.
- [ ] Each refusal tells both phones why and what next.

### HQ

Source: [Death registration at HQ](issues/02-death-registration-at-hq.md).

- [ ] HQ entry with each puller choice: a recent Hitman, someone else, no Kill.
- [ ] Change puller moves the Kill.
- [ ] Revive returns the player at the next Rotation.
- [ ] A scan and an HQ entry for the same death: first write wins, no double Kill.
- [ ] Returned ends a Jail spell, and the respawned player joins at the next Rotation.

### Modes and Round controls

Sources: [Battle Royale additions](issues/05-battle-royale-additions.md), [GM round controls](issues/14-gm-round-controls.md), [Outage recovery](issues/10-outage-recovery.md).

- [ ] Deathmatch: the time limit ends play, and the most Kills wins.
- [ ] Battle Royale: Zones close on their preset Rotations with a warning one Rotation ahead.
- [ ] Battle Royale: the Safe period gives no Targets and no Kills.
- [ ] Battle Royale: in the Final arena the ring stops, pulls are not Kills, and a GM confirms the winner.
- [ ] Pause halts the clock and Targets, and resuming keeps the grid sensible.
- [ ] Wrap-up: deaths can still be entered and corrected until a GM confirms, and nothing changes afterwards.
- [ ] Late joiner enters Deathmatch at the next Rotation and Battle Royale at the next Round.
- [ ] Remove repairs the ring with no Kill.
- [ ] Next Round: only the Roster carries over.

### Roster

Sources: [Join flow](issues/09-join-flow.md), [Same and unknown names](issues/15-same-and-unknown-names.md).

- [ ] A duplicate name is refused at join and at a GM rename.
- [ ] "Ask again" works.
- [ ] A rename mid-Round messages nobody.

### TV board

Source: [TV board content](issues/07-tv-board-content.md).

- [ ] Shows the top 8 Kills, the count alive, the Zones and the timer.
- [ ] Never shows a victim's name or who hunts whom.
