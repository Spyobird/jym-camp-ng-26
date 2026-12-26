---
status: proposed
---

# Side-quest points are Bonus Kills in the running Round

GMs reward side quests by awarding a player Bonus Kills from the admin panel. A Bonus Kill is a Kill: it adds to the player's Kill count in the running Round, so the TV board, the result, the bot's running count and the Deathmatch Top ring split all see it, in both modes. There is no record of each award and no new store field. The award adds its amount to the running `kills` count each participant already has, which deaths, Change puller and Revive move by one each. A player's Bonus Kills are their Kill count minus the death records crediting them. We chose this because side quests had to count for something on the night, and the Kill count is the only score the game has. Reusing it changes no engine rule, ring or message flow.

This reverses two lines of the spec: a Kill is no longer only a death with a puller, and side quests are no longer entirely out of scope. The side-quest content stays out of scope; the system only sends a GM's Broadcast and records the award.

Status is proposed until the user confirms it.

## Considered Options

- Round points beside Kills, with a new score of Kills plus points: rejected. A second score would change the result, the board and the Top ring for the same effect.
- A night-long points tally separate from Kills: rejected for now ("points = Kills for now"). It would bring back the scoreboard across the night that the spec rules out.
- One record per award, with a note and an Undo each: rejected. The count minus the death Kills already shows the bonus part, and a minus amount takes back a mistake.
- Automatic awards by a quest QR code scanned with the bot: deferred. It needs per-quest codes, one scan per player and scanning outside a Round.

## Consequences

- In Battle Royale, Bonus Kills only change the board, since the last player alive wins.
- A side quest can lift a Deathmatch player into the Top ring at the next split.
- Bonus Kills belong to their Round and do not carry over, like every Kill.
- Without a record per award there is no log of who was awarded what and when, and a second GM's repeated award is not caught.
- A take-back can never go below the player's death Kills, so it never removes a real Kill.
