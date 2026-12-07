# Target assignment rules

Type: grilling
Status: resolved

## Question

What exactly happens to every player's Target on a Rotation, on a Kill, and on a respawn? Cover both game modes and the edge cases: a Hitman left targetless between a Kill and HQ registering it, two players who are each other's Target, a respawn landing mid-Rotation, and very few players left alive.

## Answer

Provisional until the planning committee agrees. The reasoning and rejected options are in [ADR 0001](../../../docs/adr/0001-ring-repaired-at-hq-registration.md).

1. **Shape**: all living players form one ring, each hunting the next. May loosen later to any one-to-one pairing.
2. **Round start**: the first assignment is Rotation zero. The five-minute clock runs from then and never shifts because of Kills.
3. **Rotation**: the whole ring is reshuffled, and nobody keeps the Target they just had where numbers allow.
4. **Death**: the system changes nothing at the sash pull. A pulled player stops hunting on their honour and walks to HQ.
5. **Kill**: when HQ registers the death, the Kill is logged to the Hitman, the dead player leaves the ring, and the dead player's current Hitman inherits their current Target.
6. **Straddled Kill**: a Kill is valid if the dead player was the puller's Target at the moment of the pull. Credit goes to the player who pulled, however many Rotations ago (more than one is not expected). The ring is still repaired as it stands at registration: if Ana pulled Ben before a Rotation that gave Ben a new Hitman Cal and Target Dee, Ana gets the Kill only and Cal inherits Dee.
7. **Wrong pull**: pulling a non-Target's sash never reaches the system. GMs on the ground handle it.
8. **Deathmatch respawn**: death registered at HQ, then Jail, then an HQ GM marks the player returned, then they wait at HQ, safe and with no Target, and join the ring at the next Rotation. The system knows nothing about the Jail.
9. **Battle Royale**: a dead player becomes an NPC and is out of the ring for good. The ring shrinks under the normal rules to two players hunting each other; one left ends the Round, unless the final arena takes over first.
10. **Thin ring in Deathmatch**: no special rule if the ring briefly drops to two or one.

Edge cases from the question: a Hitman is targetless only for the dead player's walk to HQ; two players are each other's Target only when two are in the ring; a respawn mid-Rotation waits for the next Rotation.

## Comments

2026-11-28: points 4, 5 and 6 of the answer are amended by [Death entry flows](08-death-entry-flows.md). The system is now live at the Hitman's scan and repairs the ring there; the rules above for HQ registration apply only to the fallback path.
