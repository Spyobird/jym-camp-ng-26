# Roster and onboarding

Type: grilling
Status: resolved

## Question

How does a player get onto the roster on Day 1 with a photo and a linked Telegram account? A Telegram bot cannot message a user who has not started it first. Decide who enters the data, how the photo is captured and stored, how a player is tied to their Telegram account, and how GMs are marked as GMs.

## Answer

Provisional until the planning committee agrees.

1. **Link once**: a player joins once and is on the Roster for every Round of the one night. No proof of identity is asked for.
2. **Join happens in the bot**: the player scans a QR code, taps Start, and is on the Roster. No web join page, no room code. Tapping Start is what lets the bot message them.
3. **Roster fields**: name, photo, Telegram link. Any grade attribute belongs to [Grading and matchmaking](06-grading-and-matchmaking.md).
4. **GMs**: never play, are not on the Roster, and the system does not track who they are. They have Telegram but the system does not need it.
5. **Admin panel**: HQ runs everything from a web admin panel behind one shared passcode. No per-GM logins, so the system cannot say which GM made a change. Accepted.
6. **Manual fixes**: on the admin panel a GM can add, fix or remove a Roster entry by hand (name, photo upload).
7. **Left open**: where the name and photo come from, self-entered with a selfie or claimed from an imported list. Moved to [Join flow](09-join-flow.md). If an import is used, its file format is not yet fixed.

## Comments

2026-11-29: [Join flow](09-join-flow.md) dropped the photo for now: the Roster is name and Telegram link only.
