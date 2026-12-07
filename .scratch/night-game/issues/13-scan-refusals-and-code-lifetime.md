# Scan refusals and code lifetime

Type: grilling
Status: resolved
Blocked by: 12

## Question

What happens when a Hitman's scan is not a clean Kill? [QR scan mechanics](11-qr-scan-mechanics.md) fixed a one-use code minted on demand. Decide:

- How long a code lives (two minutes is the starting suggestion).
- A scan that lands just after a Rotation, when the scanner is no longer the dead player's Hitman: refused and sent to HQ, or accepted within a grace period.
- Whether a refused scan tells the Hitman why (wrong Target, expired code).
- Whether the Mini App scanner is built, given the results of [Real-phone scan test](12-real-phone-scan-test.md).

## Comments

2026-11-29, from [Battle Royale additions](05-battle-royale-additions.md) (provisional): two more refusals to word. A scan of an NPC is refused as not your Target. Every scan during the Safe period is refused, and the dead player is sent to HQ if the pull came before it began.

2026-12-06, from [Outage recovery](10-outage-recovery.md) (provisional): the bot must refuse a scan that reaches it more than a short time after it was made, because Telegram re-delivers queued updates after a service outage (kept up to 24 hours, order and pace undocumented) and the paper log is the record for that period. This ticket decides the window and the refusal wording. The message's date field looks usable to judge age, but the docs do not promise it is the moment the player tapped: worth a check in [Real-phone scan test](12-real-phone-scan-test.md). No scan is accepted during a Pause.

## Answer

2026-12-07. Provisional until the planning committee agrees.

1. **Code lifetime**: two minutes from the tap on "Show my code". A fresh tap cancels the old code.
2. **Scan after a Rotation**: a code remembers who the dead player's Hitman was when it was minted, and only that player can redeem it, within its lifetime, even if a Rotation has passed. The Kill goes to the scanner and the ring is repaired on the current ring: the dead player leaves and their current Hitman inherits their Target. A code minted after the Rotation for a pull made before it is refused as not your Target and goes to HQ entry, where a GM can pick an earlier Hitman.
3. **Only a recorded Kill uses up a code.** A refused scan (a bystander, the wrong Hitman) leaves it valid until it expires.
4. **Late scans**: a scan whose tap (the message date field) is more than 30 seconds old when it reaches the bot is refused; the paper log at HQ is the record.
5. **A dead Hitman's scan is refused**, even on a code minted while they were alive. If they pulled before they died, a GM can credit them through HQ entry.
6. **Every refusal says why and what next, on both phones.** Exact wording belongs to the bot's message voice (still fog on the map).

| Refusal | Hitman is told | Code's owner is told |
| --- | --- | --- |
| Not your Target (includes an NPC, your own code) | No Kill | That scan did not count; you are still alive |
| Code expired or already used | Ask them to show a new code | Tap "Show my code" again |
| Safe period or Pause | No Kills now | If your sash was pulled before it, go to HQ |
| Scan arrived late | Go to HQ | If your sash was pulled, go to HQ |
| You are dead | You are dead; a pull before your death goes to HQ | If your sash was pulled, go to HQ |

7. **"Show my code" refuses to mint** a code that could never be scanned: for a dead player or NPC ("you are already dead"), with no Round running, and during a Pause or Safe period ("no Kills now; if you were pulled before it, go to HQ").
8. **Mini App scanner: not built.** Revisit only if the Android camera scan in the rehearsal fails; it reads the same codes, so nothing else changes.
