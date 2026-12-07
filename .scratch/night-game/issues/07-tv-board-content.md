# TV board content

Type: prototype
Status: resolved
Blocked by: 01

## Question

What does the TV board show in Deathmatch and in Battle Royale? Known wants: a scoreboard of Kills and a Rotation timer. Decide what must stay hidden so the board does not leak who is hunting whom or who is an NPC.

## Answer

2026-11-29. Reacted to in [the TV board prototype](../prototypes/tv-board-content.html), variant B. Provisional until the planning committee agrees.

1. **Layout**: clock first. The Rotation timer is the biggest thing on the board and stays in the same place and at the same size at all times.
2. **Announcements**: shown in a reserved slot above the clock (closure warning, closure, Safe period, Final arena, winner). They never move or shrink the clock and never cover the screen.
3. **Scoreboard**: the top 8 players by Kills in a side column, not the whole Roster. It is marked final once it freezes at the Safe period or the Round's end.
4. **Dead players are never marked**: the board shows no dead, jailed or NPC status against any name. Battle Royale shows only the count alive ("23 of 40 alive").
5. **No victims named**: nothing on the board says who was killed, because that reveals an NPC and hints at the killer's next Target. Variant B has no Kill feed; if one is added later it reads "Mei made a Kill".
6. **Never shown**: who is hunting whom.
7. **Battle Royale extras**: the Zone list with closed Zones struck through and the next to close highlighted during its warning Rotation.
8. **Safe period**: the timer counts down to the Final arena. **Final arena**: the clock shows as stopped and the board shows the count of survivors, not their names.
9. **Deathmatch**: the time left in the Round is shown beside the Rotation timer.

Not settled here: player photos on the board, and the exact wording of announcements (the map's bot message wording covers the same text).

## Comments

2026-11-29, from [Battle Royale additions](05-battle-royale-additions.md) (provisional): in Battle Royale the board also has to carry players alive, open Zones, the warning and announcement of each closure, the Safe period countdown, the Final arena call and the winner. The Kill scoreboard freezes when the Safe period starts.
