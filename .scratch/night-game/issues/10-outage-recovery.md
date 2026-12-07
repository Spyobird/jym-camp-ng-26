# Outage recovery

Type: grilling
Status: resolved

## Question

What happens when the service or the internet drops mid-Round? [Hosting and stack](04-hosting-and-stack.md) fixed one Cloud Run instance with an in-process Rotation clock, state in Firestore, and venue internet as a hard dependency. Decide what must survive a restart of the instance (the Rotation clock, the ring, unsent Target messages), what HQ does while the admin panel is unreachable (paper log of deaths, entered afterwards?), and when a Round is paused or voided rather than carried on.

## Comments

2026-11-28: [Death entry flows](08-death-entry-flows.md) made the Hitman's QR scan the main death entry, so an outage now also stops Kills being recorded on the field, not only at HQ.

2026-12-06, grilling round 1 (provisional):

- Players reach Telegram on their own mobile data; venue Wi-Fi only carries the HQ laptops and the TV. So there are two failures: the venue link going (HQ and TV blind, field fine) and the service going (everyone blind).
- The Rotation clock is computed from a stored Round start time, not kept in memory. A restarted instance resumes on the original five-minute grid; Rotations missed while down collapse into one reshuffle on boot.
- After a restart or failed send, the bot re-sends the current Target to every player not yet sent this Rotation's, and drops older unsent ones.
- A sash pull on your own Target counts even when the scan cannot go through. It counts only on the Target the Hitman was last sent. The dead player walks to HQ, HQ logs death and puller on paper, and a GM enters it through the HQ fallback entry once the panel is back.
- A pause is always a GM's decision, never automatic. Rule of thumb: an outage shorter than one Rotation is played through; longer, GMs whistle a freeze. "Resume" shifts the time limit by the paused time and starts a fresh Rotation.

## Answer

Provisional until the planning committee agrees. Outages are expected to be rare, so this is a small contingency: nothing below asks for a new subsystem.

1. **Two failures, not one.** Players are on their own mobile data. The venue link going leaves HQ and the TV blind while the field is fine; the service going leaves everyone blind.
2. **Rotation clock survives a restart.** It is computed from a stored Round start time, so a restarted instance resumes on the original five-minute grid. Rotations missed while down collapse into one reshuffle on boot.
3. **Target messages.** After a restart or a failed send, the bot re-sends the current Target to every player not yet sent this Rotation's, and drops older unsent ones.
4. **Pulls while the system is down still count**, but only on the Target the Hitman was last sent. The dead player walks to HQ, HQ logs the death and the puller on paper, and a GM enters it through the HQ fallback entry once the panel is back.
5. **Scans made during a service outage are not trusted.** Telegram keeps undelivered updates up to 24 hours and retries them, with no documented order, count or pace, so a late scan could collide with the same death entered from paper. The paper log is the only record; the bot refuses a scan that reaches it more than a short time after it was made. The window and the refusal wording belong to [Scan refusals and code lifetime](13-scan-refusals-and-code-lifetime.md).
6. **Pause** (new glossary term) is always a GM's decision, never automatic. Rule of thumb: an outage shorter than one Rotation is played through; longer, GMs whistle a freeze. During a Pause nobody has a Target, no pull counts and no scan is accepted, while HQ entry stays open for pulls made before the whistle: the same rules as the Safe period.
7. **Telling people.** With the service up, a Pause sends every player a bot message and turns the TV board to "PAUSED" with the timer stopped. With the service down, the whistle is the only signal.
8. **Resume** shifts the time limit by the paused time and starts a fresh Rotation. Because Battle Royale Zone closures sit on Rotations, they shift with it. Resume is allowed before the paper log is entered; the panel only advises entering it first. A late entry removes the dead player from the ring when it is entered, and a Hitman sent that dead player meanwhile loses that Rotation.
9. **Venue link down, service fine: no Pause.** HQ moves to a phone hotspot and logs on paper until it is back. The TV keeps counting down from the last end time it got and shows a "connection lost" mark.
10. **No void in the system**, only "end Round now". A Deathmatch Round ended early ranks by the Kills recorded; a Battle Royale Round ended early has no winner. Whether the result counts or the Round is replayed is the GMs' call, outside the system.
