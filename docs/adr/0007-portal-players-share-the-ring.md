---
status: accepted
---

# Players without Telegram play on a web Portal, in the same ring

Some campers have a browser but no Telegram. They play on a web page, the Portal, served by the existing service. To the engine a Portal player is an ordinary player whose ID is `web-<entryId>` and whose `chatId` is null, so they share the Rounds, the ring and every rule. Three things Telegram gave for free are replaced. Identity is a secret personal link shown by a GM, which both joins and signs back in. Delivery is a polled page built from the live state, with the bot's messages stored beside it. The scan is a link to the Portal instead of the bot, and a code carries whichever link suits the one Hitman it is good for. We chose this because it adds players without changing a rule, and leaves a Kill between two Telegram players exactly as it was.

This amends ADR 0003, which says the engine knows a player by their Telegram account.

## Considered Options

- One web link in every code, forwarding Telegram players to the bot: rejected. It adds a step to every Kill, to serve the minority.
- A separate game or ring for players without Telegram: rejected. It splits the camp.
- Web push: rejected. On an iPhone it needs the page added to the Home Screen, which does not share its sign-in with the browser that opens scans.
- Name search on the web, as in the bot: rejected. It would show campers' names and photos to anyone with the address.
- Portal messages through the Telegram send queue: rejected. A slow write would hold up Telegram players, and a Telegram rate limit would hold up the Portal.

## Consequences

- A Portal player with a locked phone is told nothing. GMs whistle for the moments that matter.
- The personal link is a credential. Joining replaces it, so only the browser that joined stays signed in, and a GM shows the new link to sign the player back in. Ask again or Remove cancels it.
- A scan only counts in the browser the player signed in with, so joining is done with the phone's camera app. Otherwise it goes to HQ entry.
- A Target's photo on a web page can be saved, which Telegram blocks.
- A player who changes between Telegram and the Portal is a new player to the engine. It is done between Rounds.
- The Portal runs in the same service as the game, so releasing it means redeploying the game.
