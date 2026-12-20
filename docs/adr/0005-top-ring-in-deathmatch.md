---
status: proposed
---

# Deathmatch Targets form two loops: the Top ring and the rest

Amends [ADR 0002](0002-ring-repaired-at-the-hitmans-scan.md), which keeps Targets in one ring. In a Deathmatch Round with the Top ring on, each Rotation that holds at least the split threshold (default 20 players) orders the players by Kills, ties drawn at random, and splits them into two loops: the Top ring, the players with the most Kills (default 10), and the rest. Each loop is reshuffled on its own, and between Rotations each loop is repaired on its own exactly as ADR 0002 describes: the scan, the HQ fallback and the Hitman's inheritance all stay inside the dead player's loop. The loops never merge mid-Rotation. Battle Royale keeps one ring. We chose this so the leaders hunt each other: in one ring a leader's Target is usually a weak player, so the top of the ranking is settled by who drew easy Targets rather than by even matches.

Status is proposed until the user confirms it.

## Considered Options

- One ring, as before: rejected for Deathmatch. Leaders rarely meet, and the ranking at the top rewards easy draws.
- A Top ring in Battle Royale too: rejected. Battle Royale has no Kill ranking to protect; the last player alive wins.
- Merging the loops when one runs thin between Rotations: rejected. It adds a mid-Rotation reshuffle and messages for a case the next Rotation fixes within one Rotation length.

## Consequences

- Being just outside the Top ring is easier than being just inside it: the player ranked 11th hunts weaker players than the one ranked 10th. Accepted.
- A player left alone in a loop (their loop's last other player died or was removed) has no Target until the next Rotation. Accepted.
- At Rotation zero everyone has zero Kills, so the first Top ring is a random draw.
- The bot says nothing about loops, and the TV board does not show them.
- Two more Deathmatch start settings, fixed for the Round: the Top ring size (0 is off) and the split threshold.
