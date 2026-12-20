# Bot message voice

Type: prototype
Status: resolved
Blocked by: 14, 15

## Question

How do the bot's messages read? Make a rough take of the full message set in one or two voices and react to it: join, Round start, Target on a Rotation, inherited Target, death (scan and HQ entry), Kill recorded, Change puller, Revive, Returned from Jail, NPC, Zone warning and closure, Safe period, Final arena, Pause and resume, Round end, and every refusal line listed in [Scan refusals and code lifetime](13-scan-refusals-and-code-lifetime.md).

## Answer

2026-12-08. Provisional until the planning committee agrees. Prototype: [bot-message-voice.html](../prototypes/bot-message-voice.html) (both voices side by side). The chosen message set, ready to copy: [bot-message-voice.md](../prototypes/bot-message-voice.md).

1. **Voice B, Handler**: the bot speaks as the player's contact at the agency. Voice A (plain) is rejected.
2. **Emoji markers**: each message leads with one emoji for its kind (🕶 agency notice, 🎯 Target, ✅ Kill, 💀 death, ❌ refusal, ⚠️ broadcast).
3. **The Target's name is never the first line.** Every message that carries a Target leads with a neutral line and puts the name last. Not checked: whether a phone's notification preview still shows the later lines. That check goes to [Rehearsal plan](17-rehearsal-plan.md); Telegram's spoiler formatting is the fallback.
4. **The death message does not name the killer.** One death message per mode, the same for a scan, an HQ entry with a puller and an HQ entry with no Kill.
5. **Kill messages carry the running count** for the Round.
6. **A rename mid-Round messages nobody.** [Same and unknown names](15-same-and-unknown-names.md) stands; point 10 of [GM round controls](14-gm-round-controls.md), which sent the Hitman the corrected name at once, is dropped.
7. **A removed player is told**, with how to come back (send /start and type the name again).
8. Wording of individual lines is a draft for the spec to carry; names, counts, Zones and the arena in the list are stand-ins.

## Comments

2026-12-11. The user revised the voice B wording: the Handler addresses players as "47" and names the agency "the ICA". Carried by [Revised Handler voice](50-revised-handler-voice.md).
