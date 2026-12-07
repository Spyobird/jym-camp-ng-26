# Battle Royale additions

Type: grilling
Status: resolved
Blocked by: 01

## Question

What does Battle Royale add on top of the shared rules? Decide what the system knows and sends about NPCs (dead players who keep a sash but cannot kill or be killed), the shrinking-zone announcements each Rotation, the safe period with no kills before the final zone, and how the final arena is recorded.

## Answer

2026-11-29. Provisional until the planning committee agrees.

1. **NPC**: the dead state of a player in a Battle Royale Round and nothing more. The system marks them dead for the Round, removes them from the ring and never sends them a Target again. What NPCs do on the ground is for GMs and the Night Guard.
2. **Messages to an NPC**: one message at death (keep your sash on, you cannot kill or be killed), then only the broadcasts everyone gets: Zones, Safe period, Final arena, Round end.
3. **Scanning an NPC**: refused as "not your Target", nothing recorded. It is a wrong pull and GMs on the ground handle it.
4. **Zones**: before the Round a GM types an ordered list of Zone names and the Rotation each closes on. The system announces text only; it has no map and no player locations.
5. **Closures**: happen only on a Rotation tick, in the same bot message as the new Target. The schedule is preset, and a GM can fire the next closure early or hold it from the admin panel.
6. **Warnings**: one warning at the Rotation before a closure and one announcement at the closure, on the bot and the TV board.
7. **Caught in a closed Zone**: the system records nothing. If the Night Guard's penalty is death, it is entered at HQ with no Kill credited.
8. **Safe period**: one whole Rotation before the Final arena. The bot tells everyone no kills and to move to the Final arena; nobody has a Target and every scan is refused. HQ entry stays open for pulls made before it began, with the puller credited.
9. **Final arena trigger**: whichever comes first of the schedule reaching the last Zone, the living count dropping to a number set before the Round, or a GM's button. A count trigger mid-Rotation waits for the next tick: Kills carry on until then, then the Safe period, then the arena. If the count reaches one first, the Round ends with no arena.
10. **Early arena**: remaining closures are skipped. One announcement says all Zones are closed and names the Final arena, a place name the GM typed before the Round. NPCs get it too.
11. **In the Final arena**: the ring and the Rotation clock stop and no Targets are assigned; any survivor may pull any other. Arena pulls are not Kills: the Kill scoreboard freezes when the Safe period starts.
12. **Arena deaths**: a GM at the arena taps each dead player on the admin panel. No puller is recorded and no phone is scanned.
13. **Round end**: the GM confirms the winner on the admin panel, which ends the Round and announces the winner on the bot and the TV board. There is no arena time limit and no tie rule in the system; a simultaneous pull is the arena GM's call.

Glossary: Zone, Safe period and Final arena added to `GLOSSARY.md`.
