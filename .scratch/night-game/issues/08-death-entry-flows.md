# Death entry flows

Type: prototype
Status: resolved

## Question

Which way of getting a death into the system feels right on the night? Make a rough, clickable take of each of three flows and react to them side by side:

1. **HQ enters**: the dead player walks to HQ; a GM finds them by name and photo on a GM web page and taps the Hitman to credit (current Hitman preselected, earlier Hitmen as alternatives).
2. **Player self-reports**: the dead player reports their own death through the bot.
3. **QR scan**: the Hitman scans a QR code belonging to the player they pulled, which records the Kill.

For each flow, show who is credited and how (flow 3 can credit automatically, because the scanner is the Hitman and the scan time is the pull time; flows 1 and 2 cannot know the pull time), what a player can cheat or get wrong, and what kit it needs (printed codes or a code on the phone screen).

Flow 3 makes the system live at the sash pull, which [Target assignment rules](01-target-assignment-rules.md) and [ADR 0001](../../../docs/adr/0001-ring-repaired-at-hq-registration.md) assumed was impossible. If flow 3 wins, say whether the ring is repaired at the scan and what HQ is still for.

## Comments

2026-11-27: prototype built at [death-entry-flows.html](../prototypes/death-entry-flows.html), one page with all three flows and six walkthroughs. No verdict yet: kept in view, the prototype stays. Finding so far: automatic credit is only correct under the QR flow; under HQ entry or self-report it miscredits any Kill that straddles a Rotation.

Captured on branch `prototype/death-entry-flows` (local, never merged).

## Answer

2026-11-28. Provisional until the planning committee agrees. Recorded as [ADR 0002](../../../docs/adr/0002-ring-repaired-at-the-hitmans-scan.md), which supersedes ADR 0001.

1. **Flow**: QR scan is the main way a death enters the system, with HQ entry as the fallback. Self-report is rejected: nothing forces a report or stops a gifted Kill.
2. **Scan**: the Hitman scans the code of the player they pulled. The system accepts it only if the scanned player is the scanner's current Target, credits the Kill to the scanner, and needs nobody to say who pulled.
3. **Ring repair**: at the scan. The dead player leaves the ring and the Hitman gets the dead player's Target on the spot. No targetless wait and no straddled Kill on this path.
4. **Kit**: the code lives on the player's phone, shown by the bot. No printed cards. Showing the code is the dead player's consent, so a scan with no pull needs their cooperation.
5. **Fallback**: when a scan cannot happen (dead phone, refused scan), the dead player walks to HQ and a GM enters the death, picking who pulled from the dead player's Hitmen of this Rotation and the two before. The ring is repaired at that entry. Credit is never automatic on this path, because the walk can straddle a Rotation.
6. **HQ after a scan**: the leaning is that every dead player still reports to HQ, so a GM sees the death. Because the ring is already repaired at the scan, that walk costs the Hitman nothing. May relax to "HQ for fallback and Jail return only" if that runs smoother. What the GM does when a scanned player arrives, and what happens if one never arrives, goes to [Death registration at HQ](02-death-registration-at-hq.md).

Known and accepted: two colluding players can still fake a Kill, as in every flow.
