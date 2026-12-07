# Join flow

Type: prototype
Status: resolved

## Question

How does a player's name and photo get onto the Roster when they join? [Roster and onboarding](03-roster-and-onboarding.md) fixed that joining happens in the bot (scan a QR code, tap Start), once for the whole night. Make a rough take of two flows and react to them side by side:

- **A, self-join**: after Start the player types their name and sends a selfie. No import exists.
- **B, claim**: after Start the player picks their name from an imported list that already carries their photo.

For each, show what a prank or wrong entry looks like and how a GM fixes it on the admin panel, and what the photo looks like when it is later shown to a Hitman. The verdict decides the photo source and whether a roster import is needed at all (and if so, in what format).

## Comments

2026-11-28: [Death entry flows](08-death-entry-flows.md) decided each player's QR code is shown by the bot on their phone, so joining must leave the player able to call up their code.

## Answer

Provisional until the planning committee agrees. Prototype: [join-flow.html](../prototypes/join-flow.html) (it still shows photos; the verdict below dropped them after seeing it).

1. **Self-join (flow A)**: after Start the bot asks for a name and the player types it. That is the whole join. No roster import, so no import file format.
2. **No photo for now**: the Roster holds a name and a Telegram link only. A Hitman is sent their Target's name and nothing else. This amends [Roster and onboarding](03-roster-and-onboarding.md) (fields, photo upload) and leaves the photo bucket in [Hosting and stack](04-hosting-and-stack.md) unused. Photos can come back later as an addition to this flow (a selfie step after the name).
3. **Unfinished joins are not shown**: a player who tapped Start but has not typed a name is not on the Roster and does not appear on the admin panel.
4. **Fixing a bad row**: a GM can press "Ask again" on a Roster row, which makes the bot re-ask that player for their name, or edit the name by hand.
5. **Roster check is advised, not required**: the admin panel shows the Roster for a GM to look over, but nothing stops a Round starting unchecked.
6. **Code**: the join ends by telling the player they can call up their code with a bot command.
7. **Left open**: with names only, what happens when two players type the same name, and whether a Hitman who does not know a name can hunt from it. Noted in the map's Not yet specified.
