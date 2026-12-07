# Night Game test checklist

The checklist for [Rehearsal plan](issues/17-rehearsal-plan.md), in the order to run it. Each line is: do this → expect this. The rules behind each line are in the tickets on the [map](map.md).

Needs: 3 Telegram accounts (A, B, C), one of them on an Android phone, and the admin panel and TV board open.

## 1. Android phone (do first)

If the scan fails here, the Mini App scanner has to be built.

- [ ] Scan a code with the Android camera → Telegram opens, tap Start, the Kill is recorded.
- [ ] Same scan in the dark at a dimmed screen → works in under 30 seconds.
- [ ] Screenshot the code → blocked, or note that it isn't.
- [ ] Receive a Target message with the phone locked → the name is not on the lock screen. Check an iPhone too.

## 2. Joining

- [ ] A sends Start and types a name → joined, appears on the Roster.
- [ ] B types the same name as A → refused, asked for full surname.
- [ ] GM presses "Ask again" on A → A is asked for a name again.
- [ ] GM renames B to A's name → refused.

## 3. Deathmatch Round

Start a Deathmatch with A, B and C.

- [ ] Round starts → each player gets one Target, never themselves; the TV board shows the timer and count alive.
- [ ] Wait 5 minutes → everyone gets a new Target.
- [ ] A's Target shows their code, A scans it → A gets the Kill with the right count and a new Target; the board's Kills go up; the board does not name the victim.
- [ ] A scans the same code again → refused.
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
- [ ] A new account joins mid-Round → gets a Target at the next Rotation.
- [ ] GM removes a player → their Hitman gets a new Target, nobody gets a Kill.
- [ ] Time limit runs out → Wrap-up: no Targets, HQ can still enter and correct deaths.
- [ ] GM confirms the result → most Kills wins; nothing can be changed after.

## 4. Battle Royale Round

Start a Battle Royale with two Zones and one arena. The Roster should carry over; Kills should not.

- [ ] Round starts → each player gets one Target; the board shows the Zones.
- [ ] One Rotation before a Zone closes → warning sent. On the closing Rotation → Zone shown closed.
- [ ] A scans their Target → Target is dead for good, no Returned button.
- [ ] A new account joins mid-Round → told they are in from the next Round.
- [ ] Safe period starts → nobody has a Target, scans refused.
- [ ] Final arena starts → no Targets; a GM records deaths; no Kills are counted.
- [ ] GM confirms the winner → Round ends with the last player alive as winner.

## 5. Cloud Run

On the deployed service, not localhost.

- [ ] Send Start to the bot after it has sat idle → reply within a few seconds.
- [ ] Start a Round and touch nothing for 15 minutes → all three Rotations fire on time.
- [ ] Redeploy mid-Round → the next Rotation fires at the original time, no missed or doubled Target messages, the board reconnects by itself, all Kills still there.
- [ ] Check the instance count during a Round → always exactly one.
- [ ] Send 50 messages in one burst (a test script is fine) → all arrive within a few seconds.
- [ ] Open the admin panel on the HQ laptop → the passcode works on the real URL.
