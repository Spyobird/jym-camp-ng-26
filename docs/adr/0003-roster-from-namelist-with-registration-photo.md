---
status: proposed
---

# Roster entries come from an imported Namelist and carry a registration photo, shown with the Target

The Roster is no longer built from names players type in the bot. A Namelist of camp sign-ups is imported before camp. On registration day (day 1, not the game night) a GM photographs each person against their Namelist entry at the desk, and the player links their Telegram account to it, by scanning a personal join link or, failing that, by typing their name in the bot and confirming their photo. A Hitman's Target message carries the Target's photo as well as the name. We chose this because a name alone is weak in the dark among 50 campers, and because typed names invite jokes and duplicates that GMs then fix by hand; a photo taken by a GM ties a face to a name the camp already knows.

This replaces the photo-free, self-typed-name decisions of the Join flow and Same and unknown names tickets ([09](../../.scratch/night-game/issues/09-join-flow.md), [15](../../.scratch/night-game/issues/15-same-and-unknown-names.md)) and the "no hand-add" reading of the spec. Neither earlier ADR is affected.

Status is proposed until the user confirms the open choices listed in the spec (Open questions, Namelist and photos) and the camp confirms consent for the photos.

## Considered Options

- Keep self-typed names, no photo (as built): rejected. A Target is only as good as a name the Hitman can match to a face in the dark.
- Self-typed names plus a selfie sent to the bot: rejected. Nothing ties the selfie or the name to a real camper, and it needs a photo conversation in the bot.
- A Namelist with no photo: rejected. It fixes the names but not the Hitman's problem.
- Linking only by name search, no join link: rejected as the main path. The join link at the desk needs no typing and no choosing, while the GM watches.

## Consequences

- The service must be deployed and working from registration day, and the desk depends on internet. If it is down, photos are taken with the phone camera and uploaded later; a player with no photo gets a name-only Target.
- Players no longer choose names, so the typed-name uniqueness check, "Name already taken" and the retype after Ask again go. Namelist names are unique instead, checked at import, Add entry and Edit name.
- A wrong link (a cheeky or mistaken claim) is guarded by "Is this you?" with the photo, one claim per entry with a flag to HQ on a second attempt, and Ask again, which now unlinks the account (a Remove that asks for the name again).
- The engine still knows a player by their Telegram account, so Kills follow the person who made them even if their link is corrected.
- A Kill by scan and the scanner's new Target become two messages, so a photo never sits above the dead player's name.
- Campers' photos sit in the cloud project and in Telegram chats. Consent is an assumption to confirm, and the stored photos are deleted by hand after camp; Telegram's copies cannot be.
- Altering photos for fun later is not blocked: the stored photo stays the unaltered source.
