# Same and unknown names

Type: grilling
Status: resolved

## Question

[Join flow](09-join-flow.md) left the Roster with a typed name and no photo, so a Target is a name only. Decide:

- What the bot does when a second player types a name already on the Roster (refuse, ask for a surname, or let a GM sort it out).
- Whether a Hitman who does not know the name can hunt from it, and if not, what else the Target message carries (cabin or group, a description, a photo after all).
- How HQ's name search in [Death registration at HQ](02-death-registration-at-hq.md) tells two similar names apart.

## Answer

Provisional until the planning committee agrees.

**Names are unique on the Roster.**

- The join prompt asks for the name people at camp call the player, first name plus surname initial (e.g. "Sarah T"). This amends the prompt wording in [Join flow](09-join-flow.md).
- A name that exactly matches one already on the Roster, ignoring case and spaces, is refused. The bot asks the player to type it again with a surname or initial. The player who joined first keeps their name untouched.
- The same rule holds for every way a name is set: a retype after a GM's "Ask again", and a GM's rename by hand.
- Near-matches ("Josh" and "Joshua", "Sarah T" and "Sarah Tan") are accepted without comment. The advised Roster check before a Round is where a GM spots and renames them.

**A Target is a name only.**

- The Target message carries the name and nothing else: no photo, no group or cabin, no description. Finding out who a name belongs to is part of the game, and asking around risks revealing who the Hitman hunts.
- Assumption to confirm with the committee: by game night most players know each other or wear name tags. If many are strangers, the cheapest upgrade is adding a group name to the Target message, which needs a group captured at join.

**HQ search.**

- The search matches as the GM types, on any part of the name, ignoring case. Every match is a row with the full name and its state (alive, dead, in Jail). There is no further tiebreaker; the GM asks the player at the desk.
- The bot shows a player their own Roster name in the join confirmation and on the code screen, so they can read it off their phone when asked.

**GM renames.**

- A GM may rename a player at any time, including mid-Round. Nobody is messaged. The new name appears from the next Target message, so a Hitman may hold the old name for at most one Rotation.
