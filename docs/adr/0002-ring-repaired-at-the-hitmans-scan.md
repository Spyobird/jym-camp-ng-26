---
status: proposed
---

# The ring is repaired at the Hitman's QR scan, with HQ entry as fallback

Supersedes [ADR 0001](0001-ring-repaired-at-hq-registration.md). Targets still form one ring, but the system is now live at the sash pull: the Hitman scans a QR code shown by the bot on the pulled player's phone. A scan is accepted only from the player who was the scanned player's Hitman when the code was made, so a Rotation between the code and the scan does not cost them the Kill. It credits the Kill to the scanner, removes the dead player from the ring, and gives the Hitman the dead player's Target at once. We chose this because it removes the Hitman's targetless wait and makes credit automatic and correct, which no HQ-only flow can do.

When a scan cannot happen, the dead player walks to HQ and a GM enters the death, picking who pulled from the dead player's recent Hitmen. On that path ADR 0001's rules still hold: credit to the player who pulled, ring repaired as it stands at entry.

Status is proposed until the camp planning committee agrees the rules.

## Considered Options

- HQ entry only (ADR 0001): rejected as the main path. The Hitman is idle for the whole walk, and credit rests on the dead player's word.
- Player self-report on the bot: rejected. Nothing forces a report, and a player can "die" to gift a Kill.
- Printed code cards: rejected. They need printing and linking, and can be scanned or photographed without a pull. A code on the phone has to be shown willingly.

## Consequences

- Two flows are built, not one: the scan and the HQ fallback.
- A Kill needs two working phones in the dark; a dead phone means the fallback.
- Two colluding players can fake a Kill. Accepted, as in every flow.
- Dead players are still expected to report to HQ after a scan, but the Hitman no longer waits on it.
