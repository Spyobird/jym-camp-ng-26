---
status: superseded by ADR 0002
---

# Targets form one ring, repaired only when HQ registers a death

Living players form a single ring, each the Hitman of the next, and the system changes nothing at a sash pull: it only learns of a death when HQ registers it. At that moment the Kill is credited to the player who actually pulled (valid if the dead player was their Target at the moment of the pull, even if Rotations have passed since), while the ring is repaired as it stands now: the dead player leaves and their current Hitman inherits their current Target. We chose this because the game runs on honour and a walk to HQ, so the system can never be live at the pull.

Status is proposed until the camp planning committee agrees the rules.

## Considered Options

- Any one-to-one pairing, or several Hitmen sharing a Target: rejected for now. One ring rules out two players being each other's Target while three or more are alive, and leaves nobody unhunted. A ring is one kind of one-to-one pairing, so loosening later is cheap.
- Hitman waits for the next Rotation after a Kill: rejected, it leaves them idle for up to five minutes.
- Splicing a respawned Deathmatch player into the ring at once: rejected, it changes another Hitman's Target mid-Rotation. They join at the next Rotation instead.

## Consequences

- A Kill that straddles a Rotation splits credit from repair. Ana pulls Ben at 4:50; the 5:00 Rotation gives Ben a new Hitman Cal and a new Target Dee; Ben registers at 5:03. Ana gets the Kill and nothing else, Cal inherits Dee. Cal hunted an already-dead player for three minutes, and Dee was unhunted. Accepted.
- Between a pull and its registration the Hitman has no live Target, and the dead player's own Target is safe.
