# GM round controls

Type: grilling
Status: resolved

## Question

What does a GM set before a Round and press during it, and what does each control do? The pieces are already decided across other tickets; this one fixes the whole set and its rules.

- Before a Round: mode, time limit, and for Battle Royale the Zone list and closure schedule, the living count that triggers the Final arena and the arena's name ([Battle Royale additions](05-battle-royale-additions.md)).
- During a Round: start, Pause, resume (with the advice to enter the paper log first) and "end Round now" ([Outage recovery](10-outage-recovery.md)); close a Zone early or hold it, start the Final arena, record an arena death, confirm the winner.
- Between Rounds: what carries over, and how the next Round is started.
- A player who joins after the first Round has started: do they enter the current Round, and when?
- Manual Roster fixes during a Round (remove a player who has gone home, fix a name).

The death corrections are already settled in [Death registration at HQ](02-death-registration-at-hq.md) and are not reopened here.

## Answer

2026-12-08. Provisional until the planning committee agrees. No ADR: nothing here is hard to reverse.

1. **Setup**: before a Round a GM picks the mode. Deathmatch takes a time limit. Battle Royale takes the ordered Zone list with the Rotation each closes on, the living count that triggers the Final arena and the Final arena's name, and has no time limit. The Rotation length is fixed at five minutes with no setting. The form comes prefilled with the last Round's settings of the same mode.
2. **Start**: one button with a confirm step showing the mode and the Roster count. Rotation zero fires at once; there is no scheduled start and no countdown. Refused while a Round is running or in Wrap-up, or with fewer than two players on the Roster.
3. **Wrap-up** (new glossary term): play stops when a Deathmatch Round reaches its time limit, when a GM presses "end Round now" in either mode, or when a Battle Royale ring is down to one outside the Final arena. The Round then sits in Wrap-up until a GM presses Confirm result. Wrap-up behaves like a Pause: nobody has a Target and every scan is refused, while HQ entry, Change puller and Revive stay open for pulls made before play stopped. The bot tells everyone time is up and to report to HQ if they were pulled; the TV board shows "Round over, results soon".
4. **Confirm result**: ends the Round, locks it, and announces the result on the bot and the TV board (top Kills in Deathmatch; the winner in Battle Royale, or no winner if it was ended early). Nothing is editable afterwards and an ended Round cannot be reopened. This amends point 9 of [Death registration at HQ](02-death-registration-at-hq.md), which locked deaths the moment the Round ended. The Final arena's "confirm the winner" in [Battle Royale additions](05-battle-royale-additions.md) is this same button.
5. **Revive in a Battle Royale Wrap-up**: reviving the last death puts the Round back into play at a fresh Rotation.
6. **Between Rounds**: only the Roster carries over. Every Round starts with everyone alive, Kills at zero and a fresh ring. The last Round's result stays viewable; there is no scoreboard across the night.
7. **Late joiner**: a player who finishes joining during a Deathmatch Round enters the ring at the next Rotation. During a Battle Royale Round, or during any Wrap-up, they wait for the next Round. The bot tells them which.
8. **Remove**: takes a player off the Roster at once, in any state (alive, dead, NPC, waiting at HQ). If they were in the ring it is repaired as at a death: their Hitman inherits their Target. No Kill is credited and nothing is added to the death list; Kills they already made stay for that Round. A Remove lowers the Battle Royale living count like a death, for the Final arena trigger and for the ring down to one.
9. **Coming back**: a removed player sends Start to the bot and types their name again, and is then a late joiner. There is no restore button and no "sit out this Round" control.
10. **Name fix mid-Round**: a hand edit or "Ask again" works while a Round runs, and the Hitman hunting that player is sent the corrected name at once.
11. **Close a Zone early**: the warning goes out at the next Rotation and the closure at the one after; never instant. It does nothing if the next closure's warning is already out.
12. **Hold a Zone**: each press pushes that closure and every later one back by one Rotation, with no cap. Holding the last Zone delays the Final arena; the Start Final arena button is the way past a held schedule.
13. **Start Final arena**: behaves like the count trigger: Safe period at the next Rotation, Final arena at the one after. Undoable until the Safe period starts.
14. **Pause**: available in normal play and in a Safe period (which restarts as a full Rotation on resume). Not offered in the Final arena or in Wrap-up, where the clock is already stopped. Resume is as set in [Outage recovery](10-outage-recovery.md).
15. **Confirm taps**: "end Round now", Start Final arena, Confirm result and Remove each ask for one confirm tap. No second passcode.

Glossary: Wrap-up added to `GLOSSARY.md`.

## Comments

2026-12-08, from [Bot message voice](16-bot-message-voice.md) (provisional): point 10 is amended. A name fix mid-Round messages nobody; the new name appears from the next Target message, as in [Same and unknown names](15-same-and-unknown-names.md). Point 8 gains a message: a removed player is told, with how to come back.
