# Night Game system spec

Status: draft, built from the 17 resolved decisions in [map.md](map.md), amended by the Namelist and registration photo decisions ([ADR 0003](../../docs/adr/0003-roster-from-namelist-with-registration-photo.md), [ADR 0004](../../docs/adr/0004-photos-stored-in-firestore.md)). Players without Telegram play on the Portal, specified in [its own spec](../web-portal/spec.md) ([ADR 0007](../../docs/adr/0007-portal-players-share-the-ring.md)), which adds to this one: where a sentence here speaks of Telegram, a Portal player's part is in that spec. Vocabulary is in [GLOSSARY.md](../../GLOSSARY.md); the ring-repair, Namelist and photo-storage decisions are in [docs/adr/](../../docs/adr/).

How the sections group, and the names cross-references use:

- **Game engine rules**: Domain model, Round lifecycle and the Rotation clock, Ring rules, Deathmatch rules, Battle Royale rules, Pause and outages.
- **Telegram bot**: Join flow, Commands and buttons, Message catalogue, Death by scan, Token and code rules, Known device facts and limits, Telegram platform constraints.
- **Admin panel**, **TV board**, **Architecture**, **Live updates**, **Operations on the night**, **Testing and rehearsal**.
- **Open questions** closes the spec: what the decisions left unsettled, grouped by area. Settle the ones a ticket depends on before building it.

## Overview

The Night Game is a live physical game played at a church youth camp on one night in late December 2026. Every player wears a sash and hunts one assigned player, their Target, while being hunted by another, their Hitman. A Kill is a sash pull on a Hitman's own Target that the system has recorded. The night is played as several Rounds, each in one mode: Deathmatch (dead players respawn, most Kills wins at the time limit) or Battle Royale (dead players become NPCs, last player alive wins).

People:

- **Players**: 30 to 50 campers, each with a phone that has Telegram or, failing that, a browser: a **Portal player** plays on a web page, the **Portal**. Each is on the **Namelist**, imported from camp sign-ups before camp, and has a registration photo taken on day 1. Each joins the Roster once, by linking their Telegram account to their Namelist entry, or by opening their personal link on the Portal, and stays on it for the whole night.
- **GMs**: 10 to 20 staff who run the game and never play. They are not on the Roster and the system does not know who they are. They staff three HQs and the field, and the registration desk on day 1.

Two days use the system:

- **Registration day** (day 1 of camp): at the registration desk a GM photographs each player against their Namelist entry, and the player links their Telegram account or joins on the Portal. The service must be deployed and working from this day.
- **The night**: the Rounds.

Four surfaces, all served by one service:

- **Telegram bot**: where players on Telegram play. It links a player's Telegram account to their Namelist entry, which puts them on the Roster; sends each player their Target, by name and photo, on every Rotation; shows a player's QR code when their sash is pulled; receives the Hitman's scan of that code; and sends all timed and broadcast messages. (See Telegram bot.)
- **Portal**: a web page where players without Telegram play the same Rounds in the same ring: it shows their Target, their code and the bot's messages. It sends no notifications. (See the [Portal spec](../web-portal/spec.md).)
- **Admin panel**: a web page behind one shared passcode, used at every HQ, by the GMs running the Round, and on a phone at the registration desk. GMs import and edit the Namelist, take registration photos, set up and start Rounds, enter and correct deaths, mark Deathmatch players Returned, Pause, run Battle Royale Zones and the Final arena, and confirm results. (See Admin panel.)
- **TV board**: a web page on a TV showing the Rotation timer, announcements, the top Kills and, in Battle Royale, the count alive and the Zones. It never shows who hunts whom or who is dead. (See TV board.)

Unless stated otherwise, every game rule in this spec is provisional until the camp planning committee agrees the rules. Sections marked "(provisional)" are entirely so; the engine must keep these rules easy to change.

## Out of scope

- Side-quest content: the Freelancer clues and the quests themselves, and whether a player has done one. GMs on the ground judge that. The system only sends a GM's Broadcast and records the Bonus Kills a GM awards (see Admin panel).
- Jail PvP games. Jail masters run them without the system; the system does not track who is in Jail.
- Night Guard enforcement of Zones and of NPC shouting. The system has no map and no player locations.
- The route a dead player walks after a scan (to HQ, to Jail, or neither). This is a ground rule for the planning committee. The system assumes every dead player reports to HQ and does not enforce it.
- Wrong pulls (a sash pulled that was not the puller's Target). They never reach the system; GMs on the ground handle them.
- Grading players or biasing the ring by skill or Kills. Players who cannot run are handled outside the system.
- Voiding or replaying a Round. Whether a result ending early counts is the GMs' call.
- A scoreboard across the night. Each Round stands alone.
- Tracking which GM did what.
- Altering registration photos for fun (filters, costumes and the like). Not built now. Nothing blocks it later: the stored photo is kept unaltered as the source, so an altered copy can be stored beside it and sent instead, with no retake.
- Proving identity beyond the registration photo. A wrong link is caught by the "Is this you?" photo check, one claim per Namelist entry, and HQ's eye (see Join flow).
- Keeping photos after camp. They are deleted by hand after camp (see Operations on the night).

## Domain model

This is the conceptual model. Physical storage is in Architecture.

### Namelist, player and Roster

The **Namelist** is the list of people signed up for camp. A **Namelist entry** holds a name and, once taken at registration, a **registration photo**. Entries come from a CSV import before camp, or from HQ adding one by hand for a late sign-up.

- A Namelist name is unique, compared ignoring case and spaces. An accent typed composed or decomposed is the same; names that differ by an accent are different names. (Import and edit rules: see Admin panel.)
- An entry is **claimed** when one Telegram account, or its own Portal player, is linked to it. An entry has at most one claim, and an account claims at most one entry. (Linking rules: see Join flow.)

A **player** is a claimed Namelist entry together with the Telegram account that claimed it, or with the Portal player that did. The **Roster** is the set of players for the whole night.

- An unclaimed entry is not on the Roster and does not exist for the engine. Nor does a Telegram account that has started the bot but claimed nothing.
- The engine knows a player on Telegram by their Telegram account. Kills and Round state belong to the account, not to the entry: if a GM unlinks an account from the wrong entry and it claims the right one, its Kills go with it. A Portal player's ID is `web-<entryId>`: it belongs to the entry, and their Kills stay with the entry.
- A player leaves the Roster only by a GM's **Remove** or **Ask again**, which both release the claim. A player who comes back claims an entry again and is a new Roster entry (a late joiner).
- Editing an entry's name, or retaking its photo, changes nothing in the ring and sends no message. The new name and photo appear in the next Target message that carries them.

### Round

A **Round** is one whole game in one mode, with settings fixed at Start:

| Mode | Settings |
| --- | --- |
| Deathmatch | Time limit; Top ring size (default 10, 0 is off) and split threshold (default 20), see Ring rules, Top ring. |
| Battle Royale | Ordered Zone list, each Zone with the Rotation number it closes on; the living count that triggers the Final arena; the Final arena's name. No time limit. |

The Rotation length is a setting in both modes: a whole number of minutes from 1 to 15, fixed for the Round once it starts. The setup form is prefilled with the settings of the last Round of the same mode, each mode remembering its own Rotation length; with no last Round of that mode the length is prefilled as 5. A Round stored with no Rotation length runs at five minutes.

At most one Round exists that is not Ended. Round phases:

| Phase | Clock | Targets | New pulls count as Kills | Scans |
| --- | --- | --- | --- | --- |
| Playing | runs | yes | yes | accepted if valid |
| Paused | halted | none | no | refused |
| Safe period (Battle Royale) | runs, one Rotation | none | no | refused |
| Final arena (Battle Royale) | stopped | none | no (arena deaths have no puller) | refused |
| Wrap-up | stopped | none | no | refused |
| Ended | stopped | none | no | refused |

A Round is **running** from Start until Confirm result, Wrap-up included. Phase transitions:

| From | Event | To |
| --- | --- | --- |
| (no Round, or last Round Ended) | Start | Playing; Rotation zero fires at once |
| Playing | Pause | Paused |
| Safe period | Pause | Paused (remembers it was a Safe period) |
| Paused | Resume | Playing, or Safe period if paused from one (see Pause and outages) |
| Playing (Battle Royale) | first tick after a Final arena trigger | Safe period |
| Safe period | next tick | Final arena |
| Playing (Deathmatch) | time limit reached | Wrap-up |
| Playing, Paused or Safe period (Battle Royale) | living count reaches one | Wrap-up |
| any running phase except Wrap-up | GM presses "end Round now" | Wrap-up |
| Wrap-up (Battle Royale, entered because the living count reached one) | a Revive brings the living count back to two or more | Playing, with a fresh Rotation at once; or the Safe period, if play stopped in it or that Rotation starts it |
| Wrap-up or Final arena | GM presses Confirm result | Ended |

An Ended Round is locked: nothing in it can be edited and it cannot be reopened. Its result stays viewable.

### Player state within a Round

Every Roster player has one state in the current Round:

| State | In ring | Has a Target | Can be scanned or entered as dead | Counts as living (Battle Royale) |
| --- | --- | --- | --- | --- |
| In ring | yes | yes, when the phase has Targets | yes | yes |
| Waiting (joins the ring at the next Rotation) | no | no | see Open questions | yes |
| Dead | no | no | no (already dead) | no |
| Not in this Round (Battle Royale late joiner, or joined during Wrap-up) | no | no | no | no |

Transitions:

| From | Event | To |
| --- | --- | --- |
| On Roster at Start | Start | In ring |
| In ring | Kill by scan, HQ entry, or Final arena death | Dead |
| Dead (Deathmatch) | GM taps Returned | Waiting |
| Waiting via Returned | GM undoes Returned before the next Rotation | Dead |
| Dead (either mode) | Revive (not offered once Returned) | Waiting |
| Joined during a Deathmatch Round, before Wrap-up | join completes | Waiting |
| Joined during a Battle Royale Round, or during any Wrap-up | join completes | Not in this Round |
| Waiting | next Rotation tick | In ring |
| any | Remove | off the Roster (see Ring rules) |

A dead Battle Royale player is an **NPC**. "NPC" is only the name of the dead state in Battle Royale: the system marks them dead for the Round, removes them from the ring and never sends them a Target again. In Deathmatch the time between a death and the Returned tap is the player's time in **Jail**, which the system does not track.

### Ring, Target and Hitman

The **ring** is a cyclic order of all players In ring. Each player's **Target** is the next player in the ring; their **Hitman** is the previous one.

- Nobody is ever their own Target. A ring of one gives its member no Target.
- A ring of two makes the two players each other's Target and Hitman. This is the only case in which two players hunt each other.
- In phases without Targets (Paused, Safe period, Final arena, Wrap-up) the ring's membership is still kept up to date, but nobody holds a Target.

In a Deathmatch Round with the **Top ring** on, the ring is two separate loops from each Rotation that splits it: the Top ring and the rest. Each player's Target and Hitman are the next and previous player in their own loop, and the rules above hold in each loop on its own (see Ring rules, Top ring). Battle Royale always has one loop.

The engine keeps an **assignment history**: every Hitman-to-Target assignment with the Rotation number it belongs to and when it started and ended, including assignments made mid-Rotation by inheritance. HQ entry uses it to list a dead player's recent Hitmen.

### Rotation

A **Rotation** is the global tick, at the length set for the Round (five minutes unless the GM changes it). Rotations are numbered from zero; Rotation zero is the first assignment, at Start. At each tick the whole ring is reshuffled. The clock never shifts because of Kills. How tick times are computed is in Round lifecycle.

### Death and Kill

A **death** record holds: the dead player, the puller (a Roster player, or none), the source (scan, HQ entry, or Final arena), the time it was recorded, and the Rotation number it was recorded in.

- A **Kill** is a death with a puller, or a Bonus Kill. A player's Kill count in a Round is the number of the Round's death records crediting them plus their Bonus Kills. It is kept as a running count that each death, Change puller and Revive moves by one, so they correct it without touching the Bonus Kills.
- A **Bonus Kill** is a Kill a GM awards with no death behind it (see Admin panel, Bonus Kill). There is no record of each award: a player's Bonus Kills are their Kill count minus the death records crediting them. Bonus Kills count everywhere Kills do: the TV board, the result, the bot's running count and the Top ring split.
- A Deathmatch player can have several deaths in a Round; at most one is their **current death** (the one they are dead from now).
- Remove creates no death record.
- Death records belong to their Round and do not carry over.

### Zone

A Battle Royale **Zone** has a name, a position in the ordered list, and the Rotation number it closes on (which Hold and Close early can move). States: open → warned (during the Rotation before its closure) → closed. A Zone still open when the Safe period starts is closed then, with the closures it skipped.

### Final arena

A Battle Royale Round's last phase. Its name and its trigger count are set at Start. The Round holds a **pending trigger** flag: set by the count trigger or the Start Final arena button, cleared when the Safe period starts (or by undoing the button).

### Pause

A GM-called stop of a Round, with the time it began and the phase it interrupted (Playing or Safe period).

### Wrap-up

The stretch between play stopping and a GM pressing Confirm result. The Round records why it entered Wrap-up: time limit, "end Round now", or living count reached one.

### Result

Fixed at Confirm result:

- Deathmatch: players ranked by Kill count.
- Battle Royale: the winner (the last living player), or no winner if the Round was ended with "end Round now".

## Round lifecycle and the Rotation clock (provisional)

### Setup and Start

1. A GM picks the mode and fills its settings (see Domain model, Round).
2. Start is one button with a confirm step that shows the mode and the Roster count.
3. Start is refused while a Round is running (Wrap-up included) and when the Roster has fewer than two players. In Battle Royale it is also refused when the living count that triggers the Final arena is at or above the Roster count: the first death would force the arena with no undo. As that number is at least two, Battle Royale needs at least three players, which Start checks before any setting.
4. On Start every Roster player is In ring, alive with zero Kills, and Rotation zero fires at once: a random ring is drawn (in Deathmatch, split into a random Top ring and the rest when the Top ring is on and the Roster reaches the split threshold) and every player is sent their first Target. There is no scheduled start and no countdown.

### Rotation tick

At each tick, in this order:

1. Waiting players join the ring.
2. Battle Royale events due at this Rotation number are applied (see Battle Royale rules): Safe period start, Zone closures, Zone warnings.
3. If the phase has Targets, the ring is reshuffled (see Ring rules) and every player In ring is sent their new Target, in the same message as any Zone warning or closure. (See Telegram bot.)

### The clock

The clock is computed from stored values, never kept only in memory, so a restarted instance resumes on the same grid. The Round stores:

- `anchorTime` and `anchorIndex`: a time at which Rotation `anchorIndex` fired. Set to the Start time and 0 at Start; moved by Resume, by a Revive that reopens play and by the start of the Safe period.
- `lastFiredIndex`: the last Rotation whose tick has been applied.
- Deathmatch `endTime`: Start time plus the time limit, plus the length of every Pause.

```
dueIndex(now)  = anchorIndex + floor((now - anchorTime) / rotationLength)
tickTime(k)    = anchorTime + (k - anchorIndex) * rotationLength
```

While the phase is Playing or Safe period, the service fires the tick for `dueIndex(now)` whenever it exceeds `lastFiredIndex`. The Rotation timer counts down to `tickTime(lastFiredIndex + 1)`. In Paused, Final arena, Wrap-up and Ended no tick fires.

Deathmatch play stops when `now >= endTime`: the Round enters Wrap-up at once, mid-Rotation if need be. No tick fires at or after `endTime`.

### Missed Rotations

When the service starts and finds a Round in Playing or Safe period with `dueIndex(now) > lastFiredIndex + 1`, the missed Rotations collapse into one tick, fired as Rotation `dueIndex(now)`: one reshuffle, one Target message per player. (How the collapsed tick applies Battle Royale events from the skipped Rotations is an open question.) A Safe period that starts at a collapsed tick still lasts one full Rotation from when it starts: `anchorTime` becomes that moment and `anchorIndex` that Rotation. If a Deathmatch `endTime` passed while the service was down, the Round enters Wrap-up instead. Re-sending Target messages that failed is in Telegram bot.

### Stopping play

Play stops, and the Round enters Wrap-up, when:

- a Deathmatch Round reaches `endTime`;
- a GM presses "end Round now" (one confirm tap), in either mode, in any running phase except Wrap-up;
- a Battle Royale Round's living count reaches one in any phase other than the Final arena. This includes a count reached before a pending Final arena trigger could act: then there is no Safe period and no Final arena.

In the Final arena play does not stop on its own; a GM presses Confirm result.

### Wrap-up

- Nobody has a Target, no tick fires, every scan is refused and no new pull counts.
- HQ entry, Change puller and Revive stay open, for pulls made before play stopped. Remove stays open, except on the last living player when the Round is in Wrap-up because the living count reached one (see Ring rules, Remove).
- A player who finishes joining during Wrap-up is Not in this Round and waits for the next Round.
- Every player is told time is up and to report to HQ if their sash was pulled; the TV board shows "Round over, results soon".
- Pause is not offered.
- **Revive that reopens play**: in a Battle Royale Wrap-up entered because the living count reached one, a Revive that brings the living count back to two or more returns the Round to Playing. A fresh Rotation fires at once (numbered and anchored as on Resume), with the revived player In ring. If play had stopped in the Safe period, or a Final arena trigger is due at that Rotation, the Round goes to a full Safe period instead and nobody gets a Target.

### Confirm result

One button, one confirm tap, offered in Wrap-up and in the Final arena. It fixes the result, sets the Round to Ended, locks every death and Kill, and announces the result on the bot and the TV board:

- Deathmatch: the top Kills.
- Battle Royale: the winner, the one player still living. A Battle Royale Round that was ended with "end Round now" has no winner.

### Between Rounds

Only the Roster carries over. The next Round starts with everyone In ring, Kills at zero and a fresh ring. Players who joined during the last Round, including its Wrap-up, are on the Roster and play.

## Ring rules (provisional)

### Reshuffle at a Rotation

The whole ring is replaced by a new uniformly random cyclic order of the players In ring. No grade, Kill count or history biases it, except the Deathmatch Top ring split below, after which each loop is reshuffled on its own by these rules.

No player keeps the Target they held just before the tick where numbers allow:

- Choose uniformly among cyclic orders in which no player's new Target equals their previous Target. Players who had no Target (just joined, or a ring of one) have no constraint.
- If no such order exists (always the case with two players; possible with three), choose uniformly among the orders with the fewest players keeping their previous Target.

With at most 50 players, drawing random orders until one qualifies, with a fallback after a fixed number of draws, is acceptable.

### Repair at a death

When a player in the ring dies, by any route:

1. The dead player leaves the ring (with the Top ring split, their own loop; loops never merge between Rotations).
2. Their current Hitman inherits their current Target, at once. If the phase has Targets, the Hitman is sent the new Target at once; otherwise no Target is sent and the next tick decides.
3. If the inheriting Hitman would become their own Target (the ring was two), they have no Target.

The ring is repaired as it stands at the moment the death is recorded, whoever pulled and however long ago.

The Kill credit and the repair are separate:

- **Scan**: the scanner gets the Kill. If the scanner is still the dead player's current Hitman, the scanner inherits the dead player's Target. If a Rotation passed since the code was minted, the scanner keeps their own current Target and the dead player's current Hitman inherits.
- **HQ entry**: the puller the GM picks gets the Kill, or nobody does. The dead player's current Hitman inherits, whoever that is.

Worked case: Ana pulls Ben at 4:50. The 5:00 Rotation gives Ben the Hitman Cal and the Target Dee. Ben is entered at HQ at 5:03 with Ana as puller. Ana gets the Kill and nothing else; Cal inherits Dee.

A player's Hitman dying needs no rule of its own: when Hal (Hitman of Xan) is killed, Hal's Hitman inherits Hal's Target, which is Xan, and so becomes Xan's Hitman.

### Top ring (Deathmatch)

Two Deathmatch settings, fixed at Start: the **Top ring size** (default 10; 0 is off; 1 is refused; otherwise a whole number of 2 or more) and the **split threshold** (default 20; refused below size + 2, so the rest loop always has at least two players; ignored when the size is 0).

At every Rotation that reshuffles (Rotation zero at Start, each tick, the fresh Rotation on Resume), after Waiting players join:

1. If the size is above 0 and the ring holds at least the split threshold, the players are ordered by Kills, ties drawn at random, fresh each Rotation. The first size players form the Top ring; the others form the rest loop. At Rotation zero everyone has zero Kills, so the Top ring is a random draw.
2. Each loop is reshuffled on its own (Reshuffle at a Rotation), each player's previous Target taken from the loop they were in before.
3. Below the threshold, or with the size 0, the ring is one loop, as without the Top ring.

Between Rotations each loop is repaired on its own (Repair at a death, Remove). A player left alone in a loop has no Target until the next Rotation. The bot says nothing about which loop a player is in, and the TV board does not show it.

### Scan Kill (engine conditions)

A scan records a Kill only when all of these hold; otherwise it is refused and nothing changes. Code minting, expiry and refusal wording are in Telegram bot.

- The phase is Playing.
- The code is valid: not expired (two minutes from minting), not replaced by a newer code, not already used by a Kill, not minted before the owner's latest recorded death.
- The scanner is the player who was the code owner's Hitman when the code was minted. A Rotation passing in between does not matter.
- The scanner is not dead and has not been removed from the Round. A Waiting scanner still scores.
- The code owner is not dead (first write wins, below).
- The scan's tap time (the Telegram message date) is at most 30 seconds before it reaches the bot.

A scan of the scanner's own code, or by anyone other than the mint-time Hitman is refused as not their Target. A code minted before its owner's latest death, so any code of a dead player or an NPC, is refused as expired. A second scan by the Hitman whose Kill the code recorded changes nothing and is answered as already on the record.

### HQ entry (engine side)

The fallback when a scan cannot happen. A GM finds the dead player and picks the puller from:

- the dead player's Hitmen in this Rotation and the two before, each labelled with its Rotation number (from the assignment history, including mid-Rotation inheritances);
- "someone else": any Roster player, for older pulls such as paper-log entries;
- "no Kill": nobody is credited (for example a Night Guard death in a closed Zone).

Nothing is preselected. The pick is not checked against past Targets, and the puller may be dead by now. The death is recorded with source "HQ entry" and the ring is repaired as above.

HQ entry is refused, with the reason shown, for: a player already dead; a Deathmatch player marked Returned and waiting; anyone when no Round is running. It stays open in Paused, Safe period and Wrap-up.

### First write wins

A death is recorded only if the player is not dead at the moment of writing; the check and the write are one atomic step. A second recording of the same death (two HQs, or an HQ and a scan) is refused and shown the existing record. There is no locking and no "someone else is editing" notice. A wrong first record is fixed with Change puller.

### Change puller

On any scanned or entered death of the running Round (current or past), a GM moves the Kill to another Roster player or removes it ("no Kill"). The ring is not touched. The old and new puller are both told. Allowed until Confirm result. Not offered on an arena death, which never carries a Kill.

### Revive

Deletes a player's current death and its Kill.

- Offered only while the player is dead. Once a Deathmatch player is marked Returned, the only fix left for that death is Change puller to "no Kill".
- The player becomes Waiting and joins the ring at the next Rotation. The old ring is not rebuilt: the Hitman who inherited a Target keeps it until then.
- Works in both modes. A revived Battle Royale player counts as living again at once (this can reopen a Wrap-up, see Round lifecycle).
- Allowed until Confirm result.

### Returned (Deathmatch respawn)

- A dead player in a Deathmatch Round can be marked Returned by a GM after their time in Jail. They become Waiting, safe at HQ with no Target, and join the ring at the next Rotation.
- A mistaken Returned can be undone until that Rotation fires; the player goes back to Dead.
- A respawned player never joins the ring mid-Rotation, so no other Hitman's Target changes mid-Rotation because of a respawn.
- Battle Royale has no Returned.

### Late joiners

- A player who completes joining during a Deathmatch Round, in any phase before Wrap-up, becomes Waiting and joins the ring at the next Rotation (after a Pause, that is the Resume tick).
- A player who completes joining during a Battle Royale Round, or during any Wrap-up, is Not in this Round and plays from the next Round.
- A player who joins when no Round is running is simply on the Roster.

### Remove

- Takes a player off the Roster at once, in any state (In ring, Waiting, Dead, NPC, Not in this Round). One confirm tap. A player on Telegram is told how to come back; a Portal player gets no message, and their page says they are signed out.
- If they were In ring, the ring is repaired as at a death: their Hitman inherits their Target. No Kill is credited and no death is recorded.
- Kills they already made stay counted for that Round; existing death records are unchanged.
- In Battle Royale a Remove of a living player lowers the living count like a death, both for the Final arena count trigger and for the count reaching one.
- In a Battle Royale Wrap-up entered because the living count reached one, Remove and Ask again are refused on the last living player, with the reason: without them the Round has no true result. Confirm the result first.
- Remove releases the player's claim on their Namelist entry. To come back, the person claims an entry again (types their name in the bot, or scans their join link or, on the Portal, a new personal link), and is then a late joiner. There is no restore and no "sit out this Round" control.
- **Ask again** is a Remove with a different message: it asks the account to name itself again (see Join flow). On a Portal player it sends nothing and cancels their personal link. Every rule above applies to it.

### Thin ring in Deathmatch

No special rule. The ring may drop to two (the pair hunt each other), one (no Target) or none, and the Round runs on to its time limit; Waiting players join at the next Rotation.

## Deathmatch rules (provisional)

- **Setup**: a time limit, the Rotation length, and the Top ring size and split threshold. The time limit must be longer than the Rotation length; it need not be a multiple of it.
- **Play**: the Rotation clock runs from Start; the ring is reshuffled every Rotation; Kills are recorded by scan or HQ entry.
- **Death**: the dead player leaves the ring and is told to report to HQ. They go to Jail, which the system does not track.
- **Respawn**: an HQ GM marks the player Returned; they wait at HQ with no Target and join the ring at the next Rotation.
- **End of play**: at `endTime` (Start plus time limit plus paused time) or on "end Round now", the Round enters Wrap-up.
- **Result**: on Confirm result, players are ranked by Kill count; most Kills wins. A Round ended early is ranked by the Kills recorded.

## Battle Royale rules (provisional)

### Death and NPCs

- A dead player becomes an NPC: out of the ring for the rest of the Round, never sent a Target again, and never returning (except by Revive). They get one message at death, then only the broadcasts everyone gets: Zone warnings and closures, Safe period, Final arena, result.
- The **living count** is the number of players In ring or Waiting. Deaths and Removes lower it; Revive raises it.
- The ring shrinks under the normal rules down to two players hunting each other. When the living count reaches one outside the Final arena, play stops and the Round enters Wrap-up; on Confirm result that player is the winner.

### Zones

- Before the Round a GM types the ordered Zone list and the Rotation number each Zone closes on. The system holds names only: no map, no locations, nothing recorded about who is where.
- At each tick with Rotation number `r`:
  - every open Zone whose closing Rotation is `r` closes, and the closure is announced;
  - every open Zone whose closing Rotation is `r + 1` is warned.
  Both go in the same bot message as the new Target, and on the TV board.
- Closures happen only on a tick.
- **Close early** (the next closure): its warning goes out at the next Rotation and its closure at the one after. It does nothing if that Zone's warning is already out. Later Zones keep their Rotations.
- **Hold** (the next closure): each press moves that closure and every later one back by one Rotation. No cap. A Zone held after its warning went out is warned again at the tick before its new closing Rotation (the tick rule above). Holding the last Zone delays a schedule-triggered Final arena; Start Final arena is the way past a held schedule.
- **Caught in a closed Zone**: the system records nothing. If the Night Guard's penalty is death, it is an HQ entry with "no Kill".

### Final arena trigger

Whichever comes first:

1. **Schedule**: the closing Rotation of the last Zone is reached.
2. **Count**: the living count drops to or below the number set before the Round.
3. **Button**: a GM presses Start Final arena (one confirm tap).

The count and button triggers act like this: the pending trigger is set at once; Kills carry on as normal until the next tick; at that tick the Safe period starts; at the tick after, the Final arena starts. The button can be undone until the Safe period starts, while Paused too. If the living count reaches one before the Safe period starts, the Round enters Wrap-up and there is no Safe period or Final arena.

When the Safe period starts, every Zone still open is closed without its own warning or closure announcements. One announcement, to everyone including NPCs, says every Zone is closed, no Kills, and names the Final arena to move to.

### Safe period

- Exactly one Rotation, counted from when it starts, even when an outage made it start late. Nobody has a Target, no new pull counts and every scan is refused.
- HQ entry stays open for pulls made before the Safe period began, with the puller credited.
- The Kill scoreboard freezes when the Safe period starts: no pull from then on is a Kill. Kills entered at HQ for earlier pulls, and corrections, still change counts (see Open questions).
- A Pause during the Safe period restarts it as a full Rotation on Resume.

### Final arena

- Starts at the tick after the Safe period starts. The ring and the Rotation clock stop; no Targets are assigned; any survivor may pull any other.
- Arena pulls are not Kills. A GM at the arena taps each dead player on the admin panel: a death with source "Final arena" and no puller, no scan. The player becomes an NPC.
- The living count reaching one does not stop play on its own. There is no arena time limit and no tie rule in the system; a simultaneous pull is the arena GM's call.
- Pause is not offered.
- The GM presses Confirm result, which ends the Round and announces the winner on the bot and the TV board.

## Pause and outages (provisional)

### Three kinds of failure

Players reach Telegram on their own mobile data; venue Wi-Fi carries only the HQ laptops and the TV.

- **Venue link down, service up**: the field plays on and there is no Pause. HQ moves to a phone hotspot, or logs deaths on paper until it is back. (TV board behaviour: see TV board.)
- **Service down**: everyone is blind. Short outages (under one Rotation) are played through; for longer ones GMs whistle a Pause on the ground.
- **Telegram down, service up**: Portal players play on. Players on Telegram get no messages and cannot scan, so a code for a Hitman on Telegram goes to HQ entry. GMs judge whether to Pause.

### Pause

- Always a GM's decision on the admin panel, never automatic.
- Offered in Playing and in the Safe period. Not offered in the Final arena or Wrap-up, where the clock is already stopped.
- While Paused: the clock is halted, nobody has a Target, no new pull counts, every scan is refused and no code can be shown. HQ entry, Change puller, Revive, Returned and Remove stay open, for pulls made before the whistle. Players can still join.
- With the service up, a Pause sends every player a message and turns the TV board to "PAUSED" with the timer stopped. A Portal player sees it only on an open page, so GMs whistle too. With the service down, the whistle is the only signal.

### Resume

At Resume time `R`, for a Pause that began at `S` during Rotation `n`:

- Deathmatch `endTime` moves later by `R - S`.
- **Paused from Playing**: Rotation `n + 1` fires at once as a fresh Rotation: `anchorTime = R`, `anchorIndex = n + 1`. Everything scheduled for Rotation `n + 1` happens at that tick (Waiting players join, Zone events, a pending Final arena trigger starts the Safe period). Because Zone closures are keyed to Rotation numbers, they shift with the grid.
- **Paused from a Safe period**: the Safe period restarts as a full Rotation: `anchorTime = R`, `anchorIndex = n`, no reshuffle. Everyone is sent the Safe period message again, under the Resume line. The Final arena starts at the tick after.
- The panel advises entering the paper log before Resume, but does not require it.

A death entered after Resume removes the dead player from the ring at the moment of entry. A Hitman sent that dead player as a Target in the meantime has spent that Rotation hunting a dead player; nothing compensates them.

### Pulls during a service outage

- A pull on one's own Target still counts while the service is down, but only on the Target the Hitman was last sent. This is a ground rule; the system does not check it.
- The dead player walks to HQ, HQ logs the death and the puller on paper, and a GM enters it through HQ entry once the panel is back ("someone else" covers a puller older than the listed Rotations).
- A scan made during the outage is not trusted: one whose tap is more than 30 seconds old when it reaches the bot is refused. The paper log is the only record for the outage.

### Restart

On start-up the service reloads the Round and resumes on the stored grid (see Round lifecycle, Missed Rotations). Re-sending Target messages is in Telegram bot.

### No void

There is no void. The only way to stop early is "end Round now": a Deathmatch Round so ended is ranked by the Kills recorded; a Battle Royale Round so ended has no winner. Whether the result counts or the Round is replayed is decided outside the system.


## The Telegram bot


The bot is how players on Telegram join the Roster, receive their Targets and every timed message, and show the code a Hitman scans to record a Kill. Portal players do all of this on the Portal ([Portal spec](../web-portal/spec.md)). The bot is part of the one service (see Architecture). The bot carries out the outcomes of the Game engine rules; it does not decide them. Where this spec says "the ring is repaired" or "the Kill is credited", the rule itself is in Game engine rules.

**Provisional.** Every game rule in this spec is provisional until the camp planning committee agrees. The deep-link mechanism, the device facts in "Known device facts and limits" and the Telegram facts in "Telegram platform constraints" are technical findings, not committee rules.

**Wording.** Message text quoted in this spec is the settled draft and is to be carried as written. Names, counts, Zones, the arena, the time limit and the Rotation length in quoted text are stand-ins to be filled from live data: `Ana L` is the recipient or code owner, `Ben K` the dead or scanned player, `Dee M` a Target, `Cal W` a winner, `Field`/`Hall`/`Courtyard` Zones, `Basketball Court` the Final arena, `45 minutes` the time limit, `5 minutes` the Rotation length (`1 minute` in the singular). `47` (how the Handler addresses every player) and `the ICA` (the agency's name) are literal text, not stand-ins.

## Join flow (provisional)

A player joins by **claiming** their Namelist entry: linking their Telegram account to it, or joining as its Portal player. On Telegram there are two ways, the join link at the registration desk and a name search in the bot. Both end the same way. Without Telegram there is one way, a personal link shown by a GM (below). Nobody types a free name: every name comes from the Namelist. There is no room code, and no name search on the web.

- Tapping Start is what lets the bot message the player; a bot cannot message anyone who has not started it. Both Telegram ways begin with Start.
- A player joins once and stays on the Roster for every Round of the night.
- One claim per entry, one entry per account. Every claim is one transaction that re-checks both, so two accounts can never claim the same entry. A Portal player's claim is checked the same way.

### Registration desk and the join link (primary)

On registration day, at the desk (see Admin panel, Registration desk):

1. A GM finds the person's Namelist entry on the desk page and takes their photo.
2. The desk page then shows that entry's **join link** as a QR code: `https://t.me/<bot_username>?start=join_<entryId>` (see Token and code rules).
3. The player scans it with their phone camera, Telegram opens the bot, and the player taps Start. The bot receives `/start join_<entryId>`.
4. If the entry is unclaimed and the account has claimed nothing, the account claims it at once, with no "Is this you?" step: the GM watched it happen. The bot sends the joined confirmation (below).

The join link has no expiry and is not secret; it works only while its entry is unclaimed. A GM can show it again from the desk page at any time, for example after Ask again.

**No Telegram?** on the desk page shows the entry's **personal link** as a QR code instead. The player scans it with their phone camera, the Portal opens and asks "Is this you?" with the entry's name and photo, and **Yes, that's me** claims the entry. Opening the link claims nothing by itself. Joining replaces the link, so the QR code they joined with never signs them back in; the desk page's **Show sign-in link** does. Unlike the join link, it is secret ([Portal spec](../web-portal/spec.md), Personal link and Joining).

### Name search (fallback)

For a player who missed the desk, could not scan, or was unlinked:

1. On `/start` with no payload from an account that is not on the Roster, the bot sends the join prompt.
2. Any text from an account not on the Roster is taken as a name and searched for on the Namelist. The bot keeps no conversation state: every step is either a fresh search or a button whose data names the entry.
3. **Match rule**: an entry matches when the typed text starts at the start of any of its words and runs on from there, ignoring case, accents and punctuation, with runs of spaces treated as one. "john", "John D" and "doe" all match "John Doe"; "ohn" and "Doe John" do not. "Tan Wei Ming" matches "Tan, Wei Ming", "Jose" matches "José", "OBrien" and "O’Brien" match "O'Brien", and "Siew Hoon" matches "Siew-Hoon"; a missing space is not ignored ("Li An" does not match "Lian"). Typed text of fewer than 3 letters or digits (punctuation and spaces not counted) matches nothing and gets the Too many matches reply, unless it is an entry's whole name, so one stray letter cannot flag half the Namelist (decided by the user, 2026-12-08). In a script without upper and lower case, such as Chinese or Tamil, 2 letters are enough: "李明" matches "李明 Li Ming". Text that is the whole name of a claimed entry gets Already claimed and flags that entry, whatever else matches. The exception is an entry spelled exactly as typed (ignoring only case and spaces): it alone is then the answer, Is this you? if it is unclaimed, Already claimed and a flag if it is claimed. So "Jose" finds Jose even when José is claimed; with both unclaimed, both are offered. Nobody is offered another entry because their own is taken (ticket 56).
4. Otherwise the bot answers by the matching **unclaimed** entries:

   | Unclaimed matches | Bot sends |
   | --- | --- |
   | One | Is this you?, for that entry |
   | Two to eight | Which one is you?, one button per entry name |
   | More than eight | Too many matches: type more of the name |
   | None, but one or more claimed entries match | Already claimed: see HQ. Each claimed match is flagged to HQ |
   | None at all | No match: try again as you signed up, or see HQ |

5. **Is this you?** shows the entry's registration photo with its name and [Yes] [No] buttons. An entry with no photo gets the same question by name only.
6. **Yes** claims the entry. It is refused if, by then, the entry is claimed by another account (Already claimed, flagged to HQ) or this account has claimed another entry (Already on the Roster).
7. **No** asks the player to type their name again and to see HQ if they are not on the list.

### Joined confirmation

The confirmation depends on the Round state at the moment of the claim:

| State when the entry is claimed | Message | What happens next |
| --- | --- | --- |
| No Round running (registration day, before the first Round, or after Confirm result) | Joined | In the next Round from its start |
| Deathmatch Round in play or paused | Late joiner, Deathmatch | Enters the ring at the next Rotation |
| Battle Royale Round in any phase | Late joiner, Battle Royale or Wrap-up | In from the next Round |
| Any Round in Wrap-up | Late joiner, Battle Royale or Wrap-up | In from the next Round |

Each carries the player's own registration photo when there is one, so the player sees what their Hitman will see. (This is also the photo's first send, which stores its Telegram `file_id`; see Architecture, Message sending.) A Portal player gets the same text, without the photo, as the first message on their page.

### Wrong links

A wrong link is a Telegram account, or a Portal player, claiming someone else's entry, by mistake or as a joke. The guards:

- **Is this you?** shows the photo before a name-search claim and before a Portal claim.
- **One claim per entry.** A later attempt on a claimed entry, by join link, name search or personal link, is refused with "Already claimed" and flagged to HQ. The holder is not told.
- **The flag.** HQ sees, on that entry's row, which Telegram account (its Telegram name and username) tried and when (see Admin panel). A refused try on the Portal is flagged as "Portal". A GM checks the holder against the photo and fixes it with Ask again.
- **Ask again** unlinks the wrong holder (below), which frees the entry for its owner.
- **The Roster view** shows photo, Namelist name and Telegram account (or "Portal") side by side, and lists who has not joined, so a mismatch is visible at a glance.

### Ask again

- A GM presses "Ask again" on a Roster row. It is a Remove (see Ring rules, Remove): the claim is released, the player is off the Roster at once, and if they were in the ring their Hitman inherits their Target. The bot sends the account the Ask again message, inviting it to type its name. For a Portal player it cancels the personal link instead: no message is sent, and every browser signed in with that link says "You're signed out. See HQ for a new link."
- The account then claims an entry like any other and is a late joiner by the table above. Its Kills in the current Round stay with it. A Portal player's stay with the entry, whoever joins on its next personal link; someone who changes between Telegram and the Portal starts from zero.
- It works in any state, including mid-Round. Mid-Round it costs the player their place in the ring until they claim again, so it is meant for wrong links, mostly fixed before the first Round.

### Editing a name or retaking a photo

- A GM can edit a Namelist entry's name, or retake its photo, at any time (see Admin panel). Neither messages anybody.
- The Hitman hunting that player keeps the old name and photo until their next Target message, at most one Rotation. Every Target message sent after the change uses the new ones.

### Removed players and coming back

- When a GM presses Remove, the player is off the Roster at once, in any state, and their claim is released. The bot sends them "Removed from the Roster"; a Portal player gets no message and is signed out. If they were in the ring, their Hitman is sent their Target at once (see the message catalogue).
- A removed player comes back by claiming an entry again, by name search, join link or a new personal link. They are then a new join, handled as a late joiner by the table above. There is no restore and no "sit out this Round".

### Before and between Rounds

- After joining (usually on registration day) and before the first Round, the player has the Joined message and its Show my code button. Tapping it gets "Show my code refused: no Round", which repeats their Roster name.
- Between Rounds (after the result message and before the next Round start) the player gets nothing new; Show my code gives the same "no Round" refusal.
- Every Round starts with everyone on the Roster alive with zero Kills. Each player's Round starts with the Round start message carrying their first Target.

## Commands and buttons

### Player states

The bot's behaviour depends on the player's state:

| State | Meaning |
| --- | --- |
| Not joined | The account has claimed no Namelist entry: never started the bot, started it but not claimed, or unlinked by Remove or Ask again |
| On the Roster, no Round | Joined; no Round running |
| Alive, in the ring | Has a current Target |
| Alive, waiting | On the Roster during a Round but not in the ring yet: a Deathmatch late joiner, a Deathmatch player marked Returned, or a revived player. Joins the ring at the next Rotation |
| Waiting for next Round | Joined during a Battle Royale Round or a Wrap-up |
| Dead (Deathmatch) | Recorded dead; in Jail or walking to HQ until a GM taps Returned |
| NPC (Battle Royale) | Recorded dead for the rest of the Round |
| No Kill phase | Any player while the Round is in a Pause, Safe period, Final arena or Wrap-up |

### What the bot offers

This is the bot's interface only; the Portal's is in the [Portal spec](../web-portal/spec.md), Game screen. The interface is small: `/start`, typed text while not joined, the join buttons, the Show my code button, and a command that does the same as the button.

| Input | Not joined | On the Roster, no Round | Alive, in the ring | Alive, waiting / waiting for next Round | Dead or NPC | No Kill phase |
| --- | --- | --- | --- | --- | --- | --- |
| `/start` (no payload) | Join prompt | Not decided | Not decided | Not decided | Not decided | Not decided |
| `/start join_<entryId>` (a join link) | Claim at once, or a refusal (Join flow) | Already on the Roster | Already on the Roster | Already on the Roster | Already on the Roster | Already on the Roster |
| `/start <token>` (a scanned code) | Scan handling (Death by scan) | Scan handling | Scan handling | Scan handling | Scan handling | Scan handling |
| Typed text | Name search (Join flow) | Not decided | Not decided | Not decided | Not decided | Not decided |
| Candidate button, [Yes], [No] (join buttons) | As in Join flow | Already on the Roster | Already on the Roster | Already on the Roster | Already on the Roster | Already on the Roster |
| Show my code (button or command) | Not offered | Refused: no Round | Mints and sends a code | Not decided | Refused: already dead | Refused: Pause, Safe period, Wrap-up |

- **Join buttons** are inline buttons. Their callback data names the action and the Namelist entry (`pick:<entryId>`, `yes:<entryId>`, `no`), so the bot keeps no join conversation state. An old button tapped later is judged against the state at the tap.

- **Show my code** is a permanent "💀 Show my code" button below the text box (see Delivery rules), and an inline button under the Joined message and under the "Code expired or used" message to a code's owner. The join must end by telling the player they can call up their code with a bot command, so a command doing the same must exist (its name is not decided; the prototypes used `/code`).
- There is no player command to see the current Target again, no self-report of a death, and no in-chat scanner. The Mini App scanner is not built (see Known device facts and limits).
- The "Not decided" cells are listed under Open questions.

## Message catalogue (provisional)

### Voice rules

1. **Handler voice.** The bot speaks as the player's contact at the agency: short, dry, second person. The Handler addresses every player as "47" and calls the agency "the ICA"; HQ stays the name of the place players report to and of the GMs' corrections ("Correction from HQ"). Plain voice is rejected. New lines not quoted below are to be written in the Handler voice.
2. **One emoji leads each message**, marking its kind:

   | Emoji | Kind |
   | --- | --- |
   | 🕶 | Agency notice (join, Roster, Returned, Revive, no-Round and no-Kill notices) |
   | 🎯 | Target |
   | ✅ | Kill (recorded, or corrected) |
   | 💀 | Death, and the code caption |
   | ❌ | Scan refusal |
   | ⚠️ | Battle Royale broadcast (Zone warning, Safe period, Final arena) |
   | ⛔ | Zone closure |
   | ⏸ / ▶️ | Pause / Resume |
   | ⏹ | Wrap-up, and a Battle Royale Round ended early |
   | 📣 | Broadcast (a GM's own text) |
   | 🏆 | Result |

3. **A Target's name is never on the first line.** Every message carrying a Target leads with a neutral line and puts the name last, alone on its line (or after "Your Target:" at Round start), so a lock-screen notification preview does not show it. Whether previews show later lines, or a thumbnail of the Target's photo, is a rehearsal check (see Testing and rehearsal). If the name leaks, the fallback is Telegram's spoiler formatting on the name; if the photo leaks, sending it as a spoiler (`has_spoiler`), which blurs it until tapped.
4. **A death never names the killer.** There is one death message per mode, identical for a scan, an HQ entry with a puller and an HQ entry with no Kill.
5. **Every Kill message carries the running count**: the recipient's Kills in the current Round after the change ("That's 3", "You're back to 2").
6. **A Target is a name and a photo**: the Target's Namelist name and, when their entry has one, their registration photo. Nothing else: no group, cabin or description. A Target with no photo is sent by name only.
7. **Editing a name or retaking a photo messages nobody.**
8. **A photo never sits above another person's name.** A message carries at most one photo, of the one person it names: the Target, the candidate in Is this you?, or the player themselves in Joined. So a Kill and a new Target go as two messages (see Round start and Targets).
9. **Every refusal says why and what to do next**, on both phones for a scan refusal.
10. The bot never says who hunts whom beyond telling a Hitman their own Target, and never tells anyone the name of the player hunting them.

### Delivery rules

- "Everyone" means every player on the Roster at the time, in any state, including dead players and NPCs. "Every living player" means every player in the ring.
- An NPC gets one death message, then only broadcasts: Zone warnings and closures, Safe period, Final arena, Pause, Resume, Wrap-up, result. Never a Target.
- Nobody is sent a Target during a Pause, Safe period, Final arena or Wrap-up. An event that would hand someone a Target in those phases (an HQ entry, a Remove) changes the ring but sends no Target message; the player gets their Target at the next Rotation that assigns Targets.
- A Rotation message is one message per player: any Zone lines first, then the Target block.
- After a restart of the service or a failed send, and about 10 seconds after each Rotation, the bot re-sends the current Target to every player who has not yet been sent this Rotation's Target, and drops any older unsent Target messages. The service must therefore record, per player, which Rotation's Target was last delivered.
- A Rotation missed while the service was down collapses into one reshuffle on boot; players get one Target message for it, not one per missed Rotation.
- **The Show my code button below the text box.** Every message the bot sends that has no inline buttons (Round messages, the code photo, the Show my code refusals) carries a persistent reply keyboard with one button, "💀 Show my code". Telegram keeps it on screen once any message has carried it, all night, between Rounds too; it is never removed. A message with inline buttons (Is this you?, Which one is you?, Joined, Code expired or used) cannot also carry it, as a message has one keyboard. The join flow's other replies do not carry it either, so an account not yet on the Roster never sees it. A player who has just joined first sees it on their next bot message, normally the Round start.
- **Portal players** get the same texts, stored and listed on their page (the last 20). They go to nobody's phone, so they reach the player only when the page is open. The re-send rule and its record of delivered Targets skip them: the page reads the present Target from the live state. The button below the text box, `protect_content` and `file_id` are Telegram's only ([Portal spec](../web-portal/spec.md), Messages and Photos).

Photos:

- **A message that carries a Target carries the Target's photo** when the Target's Namelist entry has one: it is sent as a photo with the message text as its caption, with `protect_content` on (no forwarding or saving). Otherwise it is sent as text, exactly as without photos. The same holds for a re-sent Target.
- A message whose text is over 1024 characters (Telegram's caption limit) is sent as text without the photo. No message in this catalogue comes near it; only a long Zone list could.
- A photo send that Telegram refuses as a bad request is sent again at once as text without the photo, so a broken photo never stops a player getting their Target. (A blocked bot fails either way and is handled as any failed send.)
- A photo is uploaded to Telegram once. Later sends reuse Telegram's `file_id` for it and upload nothing (see Architecture, Message sending). The first send is normally the Is this you? or Joined message on registration day, so the night's Rotations upload nothing.
- The Joined and Is this you? messages carry a photo the same way: the player's own, and the candidate entry's.

### Joining and the Roster

Ask again and Removed from the Roster are sent to players on Telegram only. The name search and the join link exist only on Telegram, so their lines do too; Already claimed, Joined and the Late joiner lines are used on both. The page's own wording is in the [Portal spec](../web-portal/spec.md).

Lines marked "(draft)" are new with the Namelist and are to be confirmed (see Open questions, Namelist and photos).

| Message | Trigger | Recipient | Must contain | Must never contain | Wording |
| --- | --- | --- | --- | --- | --- |
| Join prompt | `/start` with no payload from an account not on the Roster | That account | Ask for their name as they signed up for camp | | (draft) `🕶 Good day, 47.`<br>`To get your initialisation out of the way, please provide your name, the way you signed up for camp.` |
| Is this you? | Name search with one unclaimed match, or a candidate button tapped | That account | The candidate's photo, if any; the candidate's name last; [Yes] [No] | Any other entry's name | (draft) Caption: `🕶 Is this you?`<br>`John Doe`<br>`[Yes] [No]` |
| Which one is you? | Name search with two to eight unclaimed matches | That account | One button per candidate name | Photos (they come with Is this you? once a button is tapped) | (draft) `🕶 A few files match. Which one is you?`<br>`[John Doe] [John Cena]` |
| Too many matches | Name search with more than eight unclaimed matches | That account | Type more of the name | | (draft) `🕶 Too many files match that. Give me more of your name.` |
| No match | Name search with no match at all | That account | Try again as signed up; see HQ | | (draft) `🕶 Nobody by that name on my list. Try again the way you signed up, or see HQ.` |
| Said no | [No] tapped on Is this you? | That account | Type the name again; see HQ if not on the list | | (draft) `🕶 Then give me your name again, the way you signed up. Not on my list? See HQ.` |
| Already claimed | A claim of an entry claimed by another account: join link, [Yes], or a name search for a claimed entry's whole name (unless an unclaimed entry is spelled exactly as typed) or whose only matches are claimed | That account. HQ is flagged (see Admin panel) | Someone already holds that file; see HQ | The holder's Telegram name; that the holder is told (they are not) | (draft) `🕶 Someone already holds that file. See HQ and they'll sort it out.` |
| Bad join link | `/start join_<entryId>` naming no Namelist entry | That account | Type the name instead | | (draft) `🕶 That link is no good. Type your name instead.` |
| Already on the Roster | A join link or join button from an account that has claimed an entry | That account | Their Roster name; see HQ if it is wrong | | (draft) `🕶 You're already on the books as Ana L. If that's wrong, see HQ.` |
| Joined | Entry claimed, no Round running | The player | Their own photo, if any; their Roster name; wait for the Round; Show my code explained; [Show my code] button | | `🕶 Welcome to the ICA, Ana L.`<br>`Sit tight until the Round starts. If someone pulls your sash, tap Show my code and let them scan it. Keep our honour sacred.`<br>`[Show my code]` |
| Late joiner, Deathmatch | Entry claimed during a Deathmatch Round in play or paused | The player | Their own photo, if any; Roster name; first Target at the next Rotation | | `🕶 You're on the books, Ana L. A Round is already running. Your first Target will be given at the next Rotation.` |
| Late joiner, Battle Royale or Wrap-up | Entry claimed during a Battle Royale Round or any Wrap-up | The player | Their own photo, if any; Roster name; in from the next Round | | `🕶 You're on the books, Ana L, but this Round is closed to new agents. You'll begin in the next one.` |
| Ask again | GM presses "Ask again" | The unlinked account | The ICA could not match them to their file; type the name as signed up | Any Kill or death language | (draft) `🕶 Apologies 47, the ICA can't match you to your file. Give me your name again, the way you signed up.` |
| Removed from the Roster | GM presses Remove | The removed player | That the ICA removed them; how to come back: send /start and type the name again | Any Kill or death language | `🕶 47, the ICA has pulled your file. If that's a mistake, send /start and give me your name again.` |
| Name edited, photo retaken | GM edits a Namelist name or retakes a photo | Nobody | | | No message |

### Round start and Targets

Every message in this table that names a Target carries the Target's photo, when there is one (see Delivery rules). When a scan's Kill and the scanner's new Target are sent, they are two messages in that order, so the photo sits only under the new Target. If the Target message is held back (a Pause or a later Rotation came first) or fails, the Kill message still stands on its own.

The Target block has two forms. The long form, `🎯 47, here is your new target:` then the name, is used when the Target block is the whole message: a Rotation tick with no Zone line, and a re-sent Target. The short form, `🎯 New Target` then the name, is used under another line of the same message (a Zone warning, a Zone closure, Resume) and for the new Target sent right after a Kill by scan.

| Message | Trigger | Recipient | Must contain | Must never contain | Wording |
| --- | --- | --- | --- | --- | --- |
| Round start, Deathmatch | GM starts a Deathmatch Round (Rotation zero) | Everyone, each with their own first Target | Mode; time limit; most Kills wins; new Target every Rotation length; the Target name last | Target name on line 1 | `🎯 Deathmatch is live, 47. I repeat, we are live.`<br>`45 minutes, most Kills wins. Expect a new Target every 5 minutes.`<br>`Your Target: Ben K` |
| Round start, Battle Royale | GM starts a Battle Royale Round (Rotation zero) | Everyone, each with their own first Target | Mode; one life, last standing wins; new Target every Rotation length; Zones will close; Target name last | Target name on line 1 | `🎯 Battle Royale is live, 47. One life, last one standing wins.`<br>`New Target every 5 minutes. Zones will close, so pay attention to my warnings.`<br>`Your Target: Ben K` |
| Target on a Rotation | Every Rotation tick that assigns Targets, including the first Rotation after a late join, a Returned tap or a Revive | Every living player | Neutral first line; Target name last | Target name on line 1 | `🎯 47, here is your new target:`<br>`Dee M` |
| Kill by scan | Every accepted scan | The scanner | Dead player's name; running count | A Target; any photo | `✅ Ben K is down. Well done, 47. That's 3.` |
| New Target after a Kill by scan | Accepted scan where the scanner is the dead player's current Hitman, so inherits their Target. Sent right after Kill by scan, as its own message, and only in a phase where Targets are held | The scanner | Neutral first line; the inherited Target's name last; their photo, if any | The Target name on line 1 | Short form: `🎯 New Target`<br>`Dee M` |
| Inherited Target | The ring is repaired outside a scan by the scanner: an HQ entry, a scan by the code's mint-time Hitman after a Rotation, or a Remove (or Ask again). Sent at once, and only in a phase where Targets are held | The dead (or removed) player's current Hitman, who may not be the puller | Neutral first line that there is a new Target and the last one is gone; new Target name last | The puller's name; Target name on line 1 | (draft, reordered so the photo above it is not read as the dead Target's) `🎯 New Target. Your last one is already down.`<br>`Dee M` |
| Kill already on the record | The Hitman scans again a code that already recorded their Kill | The scanner only | The Kill stands | The running count; a Target | (draft) `✅ That one is already on the record, 47.` |
| Kill recorded at HQ | HQ entry with a puller | The credited puller, alive or dead | Dead player's name; running count | | `✅ The ICA has confirmed it: Ben K is down. That's 3. Keep going, 47.` |

### Codes, deaths and corrections

| Message | Trigger | Recipient | Must contain | Must never contain | Wording |
| --- | --- | --- | --- | --- | --- |
| Show my code | Player taps Show my code (the button below the text box, an inline button, or the command) and a code may be minted | The player | The QR image (see Death by scan) with a caption: their own Roster name; hold it up for the Hitman's camera; lifetime 2 minutes | | Caption: `💀 Ana L`<br>`That's it, 47. Hold this up for your Hitman's camera. It burns in 2 minutes.` |
| Death, Deathmatch | Death recorded in a Deathmatch Round by scan or HQ entry | The dead player | They are down; report to HQ now; hands off sashes until back | The killer's name; how the death was recorded | `💀 You're down, 47.`<br>`Report back to HQ now. Hands off every sash until you're back.` |
| Death, Battle Royale (NPC) | Death recorded in a Battle Royale Round by scan, HQ entry, or a GM tapping an arena death | The dead player | They are down; report to HQ; NPC for the rest of the Round: sash stays on, cannot kill or be killed | The killer's name; how the death was recorded | `💀 You're down, 47.`<br>`Report back to HQ. You're an NPC for the rest of this Round: sash stays on, and you can't kill or be killed.` |
| Returned from Jail | GM taps Returned on a dead Deathmatch player | That player | Back in play; stay at HQ; Target at the next Rotation | | `🕶 Welcome back, 47. Stay at HQ. Your Target arrives at the next Rotation.` |
| Revive | GM revives a dead player | That player | The death is struck; alive; Target at the next Rotation, only when that Rotation will deal one | Who recorded the death or who pulled | `🕶 HQ has struck your death from the record. You're alive, 47. Target arrives at the next Rotation.`<br>With no Target coming (the Safe period is next or running, the Final arena, a Wrap-up, a Deathmatch time limit before the next Rotation, nobody else in the ring) it stops after `You're alive, 47.` A Revive that reopens play uses this form too: any Target is in the Resume message right after it. |
| Change puller, Kill taken away | GM moves the credit away from a puller (to someone else or to "no Kill") | The old puller | Dead player's name; not their Kill; new running count | The new puller's name | `✅ Correction from HQ: Ben K was not your Kill. You're back to 2.` |
| Change puller, Kill given | GM moves the credit to a puller | The new puller | Dead player's name; their Kill; new running count | The old puller's name | `✅ Correction from HQ: Ben K was yours after all. That's 3.` |

Change puller never moves the ring, so it never sends a Target. The dead player is not messaged on a Change puller.

### Scan refusals

Each refusal sends one line to the Hitman (the scanner) and one to the code's owner. If the scanner is the owner (their own code), both lines go to that one chat. When the token is unknown there is no owner to tell (see Death by scan). A dead owner is sent nothing. A second scan by the Hitman whose Kill the code recorded is not a refusal line: see Kill already on the record. The Portal gives the same answer when a scan that did record is sent again.

| Refusal | To the Hitman | To the code's owner |
| --- | --- | --- |
| Not your Target (also your own code, a code whose owner was removed, a removed scanner) | (draft) `❌ No Kill. Ben K is a non-target. Leave them be. If you pulled them before your new Target came, take them to HQ.` | (draft) `❌ That scan didn't count. If your sash was pulled, report to HQ. If not, you're still alive, 47. Get back to business.` |
| Code expired or already used (also the code of a dead player or an NPC) | `❌ That code is dead. Have your target show a fresh one.` | `❌ Your code burned out. Tap Show my code again.`<br>`[Show my code]` |
| Safe period, Pause or Wrap-up | `❌ CEASEFIRE. Stand down for the time being, 47.` | `❌ That scan didn't count. If your sash was pulled before the stop, report to HQ.` |
| Scan arrived late | `❌ That scan reached me too late. Take Ben K to HQ to make it count.` | `❌ A scan of your code came in too late. If your sash was pulled, report to HQ.` |
| You are dead | `❌ No Kill. You're down yourself. If you pulled first, take it up with HQ.` | `❌ That scan didn't count. If your sash was pulled, report to HQ.` |

Must never contain, for all refusals: the name of the owner's Hitman to the owner, or any Target of the scanner other than the scanned player.

### Show my code refusals

| Refusal | Trigger | Wording |
| --- | --- | --- |
| Already dead | Dead Deathmatch player or NPC taps Show my code | `💀 You're already down, 47. Nothing to show.` |
| No Round | No Round running | `🕶 No Round is running. You're on the books as Ana L.` |
| Pause, Safe period, Wrap-up | Round in one of these phases | `🕶 Nobody is fair game right now. If your sash was pulled before the stop, report to HQ.` |
| Didn't go through | The service failed to handle a Show my code or a scan (sent to the player who tapped) | (draft) `🕶 That didn't go through, 47. Try again.` |
| No link yet | The code's link cannot be made: the Hitman is on Telegram and the bot's username is not known yet, or the Hitman is on the Portal and the public base URL is not set | (draft) `🕶 I can't make your code just yet. Try again in a minute, or go to HQ.` |

### Battle Royale broadcasts

| Message | Trigger | Recipient | Must contain | Must never contain | Wording |
| --- | --- | --- | --- | --- | --- |
| Zone warning | The Rotation before a Zone's closure | Everyone. Living players get it in their Rotation message above the Target block; NPCs get the warning line only | Zone name; closes in one Rotation length; get out | Target name on line 1 | `⚠️ Field closes in 5 minutes. Begin your evac now, 47.`<br>`🎯 New Target`<br>`Dee M` |
| Zone closure | The Rotation a Zone closes on | Everyone, as above | Zone name closed; the Zones still open | Target name on line 1 | `⛔ Field is closed. Still open: Hall, Courtyard.`<br>`🎯 New Target`<br>`Dee M` |
| Safe period | The Rotation the Safe period starts (by schedule, count trigger or GM button) | Everyone, NPCs too | Ceasefire; no Kills for one Rotation length; every Zone is closed; the Final arena name; go there | A Target | `⚠️ Ceasefire. No Kills for 5 minutes. Every Zone is closed. Get to the Basketball Court: the Final arena is next.` |
| Final arena | The Rotation after the Safe period | Everyone, NPCs too | Arena live; no more Targets; every survivor fair game; the arena GM has the last word | A Target | `⚠️ Final arena is live. No more Targets. Every survivor is fair game. The GM at the Basketball Court has the last word.` |

Zone closures happen only on a Rotation tick. A GM closing a Zone early or holding it changes which tick carries the warning and the closure (see Game engine rules); the bot only sends what each tick carries. When the Final arena comes early, the remaining closures are skipped and the Safe period message is the one announcement that all Zones are closed.

### Broadcasts and Bonus Kills

| Message | Trigger | Recipient | Must contain | Must never contain | Wording |
| --- | --- | --- | --- | --- | --- |
| Broadcast | GM sends a Broadcast from the admin panel | Everyone | The fixed first line, then the GM's text exactly as typed | | `📣 Word from HQ, 47:`<br>`<the GM's text>` |
| Bonus Kill given | GM awards a positive amount | The player | The amount; new running count | | `✅ HQ credits you 2 for the side job. That's 5. Keep going, 47.` |
| Bonus Kill taken back | GM awards a minus amount | The player | The amount; new running count | | `✅ Correction from HQ: 2 taken off your count. You're back to 3.` |

A Broadcast is plain text with no formatting and no photo; it carries the Show my code button below the text box like every message without inline buttons. The Handler voice rules do not apply to the GM's own text. A player's reply to a Broadcast gets no answer, as any text a Roster player types today. A Bonus Kill never moves the ring, so it never sends a Target.

### Stops and endings

| Message | Trigger | Recipient | Must contain | Must never contain | Wording |
| --- | --- | --- | --- | --- | --- |
| Pause | GM presses Pause (service up) | Everyone | Paused; hold position; nobody fair game; pulled before now, report to HQ | A Target | `⏸ ROUND PAUSE. Hold where you are, 47. Nobody is fair game. If your sash was pulled before now, report to HQ.` |
| Resume | GM presses Resume (a fresh Rotation starts) | Everyone; living players get a fresh Target | Live again; fresh Target name last | Target name on line 1 | `▶️ We are live again, 47.`<br>`🎯 New Target`<br>`Dee M`<br>Into a Safe period, the Safe period message goes under the first line instead. |
| Wrap-up | Play stops: Deathmatch time limit, "end Round now", or a Battle Royale ring down to one outside the Final arena | Everyone | Time; stand down; pulled and never scanned, report to HQ now; results soon | A Target; a winner | `⏹ Time's up, 47. Stand down. If your sash was pulled and never scanned, report to HQ now. Results soon.` |
| Result, Deathmatch | GM presses Confirm result | Everyone | Round over; ranked players with Kills; the recipient's own count | | `🏆 Round over. Here's how you fare against the other agents:`<br>`1. Cal W, 7`<br>`2. Ana L, 5`<br>`3. Dee M, 4`<br>`Your count: 5.` |
| Result, Battle Royale | GM presses Confirm result with a winner | Everyone | Round over; the winner's name | | `🏆 Round over. Last one standing: Cal W.` |
| Result, Battle Royale ended early | GM presses Confirm result after "end Round now" | Everyone | Round over; called early; no winner | A winner | `⏹ Round over. Called early, no winner.` |

A Deathmatch Round ended early uses the same Deathmatch result, ranked by recorded Kills. After Confirm result the Round is locked and the bot sends nothing more about it. During a service outage the bot sends nothing; the whistle on the ground is the only signal.

## Death by scan (provisional)

### Overview

The Hitman pulls the Target's sash. The Target taps Show my code; the bot sends a QR code. The Hitman scans it with the phone's own camera; Telegram opens the bot chat; the Hitman taps Start; the bot receives `/start <token>` from the Hitman's account. When the Hitman is a Portal player the code holds a Portal link instead: the camera opens the Portal, and the scan is sent as the page opens, with no Start ([Portal spec](../web-portal/spec.md), Scanning). The service checks the scan, and on success records the Kill, repairs the ring and messages both phones. Showing the code is the dead player's consent: a scan with no pull needs the owner's cooperation. Two colluding players can fake a Kill; this is accepted.

### Step 1: minting the code (Target's phone)

1. The player taps Show my code: the "💀 Show my code" button below the text box (it posts that text), an inline [Show my code] button, or `/code`. A posted text or `/code` more than 2 minutes old (replayed after an outage) gets no code and no reply; an inline tap has no timestamp, so it always counts.
2. The service refuses to mint, with a Show my code refusal, if the code could never be scanned: the player is dead or an NPC, no Round is running, or the Round is in a Pause, Safe period or Wrap-up. It also refuses when the code's link cannot be made yet (No link yet).
3. Otherwise it mints a token and stores a code record:
   - `token`: 16 random bytes encoded base64url, 22 characters, opaque. It carries no player ID and no signature; it is looked up in the datastore.
   - `owner`: the player who tapped.
   - `hitman`: the owner's current Hitman at this moment (the **mint-time Hitman**).
   - `round`: the current Round.
   - `mintedAt`: when the service handled the tap.
   - `state`: live.
4. Any earlier live code of the same owner is cancelled (state: cancelled). Only one live code per owner exists.
5. The service renders a PNG QR code of the deep link and sends it with `sendPhoto`, `protect_content` on, and the Show my code caption. A Portal owner gets the code and the caption on their page, full screen.

### Step 2: the deep link

- Format, chosen by the mint-time Hitman, whoever the owner is: `https://t.me/<bot_username>?start=<token>` when the Hitman is on Telegram or there is none; `<PUBLIC_BASE_URL>/play#scan=<token>` when the Hitman is a Portal player.
- The whole Telegram link is under 80 characters (`https://t.me/` plus a bot username of at most 32 characters plus `?start=` plus 22). Research advice: a short bot username and medium error correction keep the QR easy to read off a dim screen.
- The Bot API cannot make a QR image. The service generates the PNG in memory and uploads it; no storage bucket or public URL is involved.

### Step 3: scanning (Hitman's phone)

On Telegram (on the Portal, step 2 opens the page and the Kill is recorded with no further tap):

1. The Hitman opens the phone camera and points it at the code on the Target's screen.
2. The camera shows the link; the Hitman taps it. The phone opens the Telegram app at the bot chat.
3. Telegram replaces the input bar with a Start button, even though the Hitman has already started the bot. The Hitman taps Start.
4. Telegram sends the message `/start <token>` from the Hitman's account. The message's `from` identifies the scanner; its `date` field is the time of the tap on Start.

On Telegram nothing is recorded until Start is tapped. A Hitman who scans and walks off has recorded nothing. The `/start <token>` message stays visible in the Hitman's chat; this is harmless because a token records at most one Kill.

### Step 4: the checks, in order

A payload that starts with `join_` is a join link, handled by Join flow, and never a scan (see Token and code rules, Join links). On every other `/start` with a payload, the service checks in this order and stops at the first refusal. Every refusal records nothing and leaves the code as it was.

```
on "/start <payload>" from scanner, with message date tapAt, received at now:
  code = lookup(payload)
  1. if code is null (never minted, or garbage):
       tell scanner "Code expired or used" (Hitman line); stop       # no owner to tell
     if code.state is used and scanner is code.hitman:
       tell scanner "Kill already on the record"; stop                  # nobody else is told
  2. if now - tapAt > 30 seconds:
       refuse "Scan arrived late"; stop
  3. if code.state is used or cancelled, or tapAt > code.mintedAt + 2 minutes,
     or code.round is not the current Round,
     or code.mintedAt is before the owner's latest recorded death:
       refuse "Code expired or used"; stop
  4. if the current Round is not in play (no Round, Pause, Safe period,
     Final arena, Wrap-up, or ended):
       refuse "Safe period, Pause or Wrap-up"; stop
  5. if scanner is not code.hitman, or scanner is code.owner,
     or scanner was removed from this Round,
     or code.owner is no longer alive in this Round (dead, NPC, removed):
       refuse "Not your Target"; stop
  6. if scanner is dead (or an NPC) in this Round:
       refuse "You are dead"; stop
  7. accept: record the Kill (step 5)
```

A scan on the Portal goes through the same checks, with the service's own clock for both times, so "Scan arrived late" cannot happen there.

The tickets fix each refusal and its condition but not their order; this order is proposed so that every scan has exactly one outcome (see Open questions). The reasoning: a late scan is untrusted whatever else holds, so it is judged before the code's own state; "dead code" is more useful to the Hitman than a phase or Target reason, because a fresh code fixes it.

### Step 5: accepting the scan

In one atomic write (first write wins, see below):

1. Record the death of `code.owner`, source "scan", puller `scanner`, at `tapAt`.
2. Credit the Kill to the scanner.
3. Mark the code used.
4. Repair the ring as it stands now (see Game engine rules): the dead player leaves the ring, and the dead player's **current** Hitman inherits the dead player's current Target.

Then the bot sends:

| Case | Scanner (Hitman) gets | Owner (dead player) gets | Dead player's current Hitman gets |
| --- | --- | --- | --- |
| Scanner is the dead player's current Hitman (the usual case) | Kill by scan, then New Target after a Kill by scan (with the Target's photo) | Death message for the mode | (is the scanner) |
| A Rotation passed since mint; scanner is the mint-time Hitman but not the current one | Kill by scan only; keeps their current Target | Death message for the mode | Inherited Target |

A scanned death is complete. It needs no HQ confirmation and nothing is pending if the dead player never reaches HQ. The dead player is still expected to report to HQ; the Hitman does not wait on it.

### Same death twice

A death can arrive by scan and by HQ entry, or by two HQ desks. The first write wins. A later scan of a code minted before that death fails check 3 and gets "Code expired or used"; the dead player is sent nothing. The Hitman whose scan recorded the Kill is told it is already on the record. A later HQ entry is refused on the admin panel (see Admin panel). The write of a scan must be atomic against an HQ entry of the same player, so one death and at most one Kill are recorded.

### When a scan cannot happen

The dead player walks to HQ and a GM makes an HQ entry (see Admin panel). This covers a dead phone, any refused scan after a real pull, a code minted after a Rotation for a pull made before it, a late scan, a pull by a Hitman who has since died, and pulls during a service outage (logged on paper at HQ). With the Portal it also covers a scan opened in a browser that is not signed in, a scan that did not get through, and a code for a Hitman on Telegram while Telegram is down. An HQ entry sends the same messages as a scan: death message to the dead player, Kill recorded at HQ to the credited puller if any, Inherited Target to the dead player's current Hitman.

## Token and code rules (provisional)

### Join links

A join link claims a Namelist entry (see Join flow). It is not a code and none of the code rules below apply to it.

- Format: `https://t.me/<bot_username>?start=join_<entryId>`. `entryId` is the Namelist entry's Firestore document ID (an auto-ID, 20 letters and digits), so the payload is 25 characters, inside the 64-character limit.
- A scan token is exactly 22 characters with no `join_` prefix, so the two can never be confused: the service routes on the prefix.
- It never expires and is not secret. It works only while the entry is unclaimed, and again after an unlink. It gives nothing the name search does not: the name search reaches every unclaimed entry too. The guard against a wrong claim is one claim per entry plus HQ's flag, not the link. A Portal player's **personal link** is the opposite: it is secret, because whoever holds it plays as that person ([Portal spec](../web-portal/spec.md), Personal link).
- The desk page renders it as a QR code, the same way as a code (a PNG made by the service).

### Lifetime

- A code lives **2 minutes** from the moment the service handles the tap on Show my code (`mintedAt`).
- A scan counts as within the lifetime if its tap time (`date` field) is at or before `mintedAt + 2 minutes`.
- A fresh tap on Show my code cancels the owner's previous code at once, whether or not it had expired.
- A code minted before its owner's latest recorded death is no good, even once they are back in the ring. If that death is revived it no longer counts, and the code is good again for what is left of its 2 minutes.
- A code belongs to the Round it was minted in; it is never good in another Round.

### Who it is good for

- Only the **mint-time Hitman**: the owner's Hitman at the moment of minting. Nobody else can redeem it: not a bystander, not the owner, not the player who became the owner's Hitman at a later Rotation.
- This holds across a Rotation: if a Rotation passes between mint and scan, the mint-time Hitman can still redeem the code within its 2 minutes. The Kill is theirs and the ring is repaired as it stands at the scan: the owner's current Hitman inherits the owner's current Target, and the scanner keeps their own current Target.
- A code minted **after** a Rotation, for a pull made before it, names the new Hitman. The puller's scan is refused as "Not your Target" and the death goes to HQ entry, where a GM can credit an earlier Hitman.

### What uses it up

- **Only a recorded Kill.** Every refused scan (bystander, wrong Hitman, own code, late, wrong phase, dead scanner) leaves the code live until it expires or is cancelled.
- Replays are therefore harmless: after a Kill the code is used, and any later Start on it, or scan of it on the Portal, records nothing: the Hitman whose Kill it is gets "Kill already on the record", anyone else "Code expired or used". In the device test, three Start taps on one code during an outage produced one acceptance and two refusals as used.

### The 30-second scan-age rule

- A scan is refused as late if `receivedAt − message.date > 30 seconds`, where `message.date` is the Unix-seconds `date` field of the `/start <token>` message and `receivedAt` is the service's clock when the update is handled.
- The `date` field is the time of the tap on Start, not of delivery (shown by the device test). Telegram re-delivers updates queued during a service outage, possibly hours later and in no documented order. The paper log at HQ is the record for that time, and a late scan must not collide with the same death entered from paper.
- A scan on the Portal has no message date: the service's clock is used for both, so it is never late. A code still dies 2 minutes after it was made.
- A normal scan in the dark took about 5 seconds from the code being sent, well inside the window.

### Show my code refusals

The service refuses to mint a code that could never be scanned:

| Player or Round state | Refusal |
| --- | --- |
| Player is dead (Deathmatch) or an NPC | Already dead |
| No Round running | No Round |
| Round in a Pause, Safe period or Wrap-up | Pause, Safe period, Wrap-up |
| The code's link cannot be made yet | No link yet |

### Refusal table, both phones

| Refusal | Condition | Hitman is told | Owner is told |
| --- | --- | --- | --- |
| Not your Target | Scanner is not the mint-time Hitman; or is the owner; or was removed; or the owner was removed | No Kill; the scanned player is not your Target; a pull made before the new Target goes to HQ | The scan did not count; if your sash was pulled, report to HQ; if not, you are still alive |
| Code expired or already used | Unknown token, cancelled, used (by another's Kill), past 2 minutes, from another Round, or minted before the owner's latest death (so any code of a dead player or an NPC) | The code is dead; ask for a fresh one | Tap Show my code again (with the button) |
| Safe period, Pause or Wrap-up | The Round is not in play | No Kills now | If your sash was pulled before the stop, report to HQ |
| Scan arrived late | Tap more than 30 s before receipt | Go to HQ to make it count | If your sash was pulled, report to HQ |
| You are dead | Scanner is dead or an NPC | You are dead; a pull before your death goes to HQ | If your sash was pulled, report to HQ |

A dead owner is told nothing. The exact lines are in the message catalogue.

## Known device facts and limits

Tested on one iPhone with one Telegram account, which both requested and scanned the code, using a throwaway bot.

| Check | iPhone | Android |
| --- | --- | --- |
| Camera scan of the deep-link QR opens the Telegram app at the bot chat | Yes | Not tested, assumed yes |
| Start appears and delivers the token for an already-started bot | Yes | Not tested, assumed yes |
| Same with the bot chat muted, archived, cleared | Yes, all three | Not tested |
| `protect_content` stops a screenshot of the code | Yes | Not tested |
| Scan off a phone screen in the dark | About 5 s from the code being sent (5, 5, 5, 9 s) | Not tested |
| `date` field on a Start tapped during a 60 s outage | Time of the tap (51, 20, 9 s old on delivery) | Not tested |

Limits a builder must keep in mind:

- **Android is an untested assumption.** It is the first check of the rehearsal (see Testing and rehearsal).
- **A second account as scanner was not tried.** The real flow always has two accounts.
- **Screenshot blocking is not relied on.** The 2-minute lifetime, the single use and the mint-time Hitman binding are what limit a copied code. A code sent as a screenshot to a colluding Hitman still works; that is accepted collusion.
- **Scanning needs two working phones in the dark.** A dead phone means HQ entry.
- If Telegram is not installed on the scanning phone, the link opens the `t.me` web page with a button to open Telegram (from Telegram's docs; not tested). A player without Telegram plays on the Portal, and a code for them holds a Portal link.
- **The Portal on real phones is not tested** until [ticket 08](../web-portal/issues/08-two-phone-check.md): whether the camera app opens the personal link and later scans in the same browser, on an iPhone and on an Android; Kills between the Portal and Telegram, both ways; a scan off a dim screen; the screen staying awake; the page after 10 minutes in the background ([Portal spec](../web-portal/spec.md), Testing).

### Fallback if the Android camera scan fails

Build the Mini App scanner, and only then:

- It uses `Telegram.WebApp.showScanQrPopup` (Bot API 6.4 or later), which opens a native scanner inside Telegram and returns the raw text of the scanned code.
- It reads the same deep-link codes; the service takes the token from the scanned URL and runs the same checks. Codes, tokens and rules do not change.
- It needs one HTTPS page served by the same service, opened from the bot. Either an inline `web_app` button (the page posts `initData` and the scanned text to the service, which must validate `initData` by HMAC-SHA-256 keyed from the bot token and check `auth_date`), or a reply-keyboard `web_app` button whose page calls `sendData` (up to 4096 bytes, arrives as a `web_app_data` message from the Hitman's account; no `initData` check; costs a permanent keyboard button in every chat).
- The page should check `isVersionAtLeast('6.4')` and tell the player to scan with the camera if it fails.
- The scan time for the 30-second rule on this path is not established by any test (see Open questions).

## Telegram platform constraints

Only constraints stated by the research, the tests or the Bot API documentation are listed here. Those from the documentation alone are marked "(docs, untested)".

- **Deep-link payload**: up to 64 characters, only `A-Z a-z 0-9 _ -`. The 22-character base64url token and the 25-character join payload fit.
- **Start delivers the payload to an already-started bot**, but only after the user taps Start; nothing is sent on scan alone.
- **A bot cannot message a user who has not started it.** Every Roster player on Telegram has started it, because both ways of joining there begin with Start. A Portal player has not, and is never messaged by the bot.
- **Callback data** on an inline button: 1 to 64 bytes (docs, untested). `yes:` plus a 20-character entry ID fits.
- **Photo reuse**: `sendPhoto` accepts a `file_id` from an earlier send by the same bot instead of a file, and uploads nothing (docs, untested). A `file_id` works for any chat of that bot.
- **Photo spoiler**: `sendPhoto` takes `has_spoiler`, which blurs the photo until tapped (docs, untested). It is the fallback if a Target's photo shows on the lock screen.
- **The `/start <token>` message carries the sender's user ID**, which identifies the scanner. No other proof of identity is used.
- **`date` field**: Unix seconds, the time of the user's tap. One-second resolution; the 30-second rule must use the service's own clock for receipt.
- **Queued updates**: when the service is down, Telegram keeps undelivered updates up to 24 hours and re-delivers them with no documented order, count or pace. Every handler must be safe to receive old updates; the 30-second rule covers scans.
- **`sendPhoto`**: up to 10 MB for an uploaded file, width plus height at most 10000, aspect ratio at most 20; caption 0 to 1024 characters. `protect_content` protects against forwarding and saving; the docs do not mention screenshots.
- **`deleteMessage`**: a bot can delete its own messages in a private chat within 48 hours of sending.
- **No QR method** in the Bot API.
- **One bot token, one receiver**: webhook on Cloud Run, long polling on localhost. Running the bot locally takes it away from the deployed service until the webhook is registered again (see Architecture).
- **Bursts**: a Rotation sends one message to every living player on Telegram at once (up to about 50; Portal players are not sent one), most of them photos once players have registration photos. A photo sent by `file_id` counts as one message like a text. The rehearsal expects a burst of 50 messages to arrive within a few seconds. Telegram's sending rate limits are not covered by the research (see Open questions); the Bot FAQ's advice is about 30 messages a second overall and about one a second per chat (docs, untested).

## Admin panel (provisional)

The admin panel is the only GM surface. GMs never use Telegram to run the game. Every rule in this section is provisional until the planning committee agrees, except access, which is a technical choice.

### Access

- One web page served by the service (see Architecture), behind one shared passcode. There are no per-GM logins, no GM accounts and no record of which GM made a change.
- GMs are not on the Roster and the system does not know who they are.
- Controls that need a confirm (listed per control below) ask for one confirm tap. No control asks for the passcode a second time.
- The panel is used on HQ laptops at three HQs, on a phone at the Final arena, and on one or more phones at the registration desk on registration day. All of them see the same screen; there is no per-HQ view. The Registration desk area is laid out for a phone.
- The panel shows campers' photos, so the passcode guards them too (see Operations on the night, Photos and privacy).

### Round states

The panel's controls depend on the state of the current Round. These are the states the panel distinguishes (the rules behind them are in Game engine rules):

| State | Meaning |
| --- | --- |
| No Round | No Round has started yet tonight, or the last one has been confirmed. |
| In play | Normal play: the Rotation clock runs and players have Targets. |
| Paused | A GM has pressed Pause. The clock is halted, nobody has a Target. |
| Safe period | Battle Royale only: the one Rotation before the Final arena. |
| Final arena | Battle Royale only: the ring and clock are stopped, no Targets. |
| Wrap-up | Play has stopped (time limit, "end Round now", or a Battle Royale ring down to one outside the Final arena), result not yet confirmed. |

A Round counts as running from Start until Confirm result, so Wrap-up is part of the running Round.

### Screen layout

The panel is one app with these areas. Exact visual layout is the builder's choice; the pages should look good, not bare.

1. **Round bar** (always at the top): mode, state, current Rotation number, time to the next Rotation (or "clock stopped"), and in Deathmatch the time left in the Round. Holds the Round controls that fit the state.
2. **HQ desk**: a name search at the top, the Roster below it with each player's photo, state and the action that fits, and this Round's death list.
3. **Round setup**: shown in place of the Round controls when the state is No Round.
4. **Zones** (Battle Royale only): the Zone schedule with its controls.
5. **Last result**: the confirmed result of the previous Round, viewable between Rounds.
6. **Broadcast**: a text box and Send, with a confirm tap that shows the recipient count. Shown in every state.
7. **Namelist**: every Namelist entry with its photo, name, the Telegram account that claimed it (or "Portal", or "not joined") and any claim flags; the CSV import and Add entry.
8. **Registration desk**: a phone page to find an entry, take its photo and show its join link or personal link.

While its polls fail, the panel keeps the last state it got and shows a "connection lost" mark, on the Registration desk page too. The mark clears by itself when a poll succeeds.

### Control availability

"Yes" means the control is shown and works; otherwise it is not offered.

| Control | No Round | In play | Paused | Safe period | Final arena | Wrap-up | Confirm tap |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Start Round | Yes | | | | | | Yes (shows mode and Roster count) |
| Pause | | Yes | | Yes | | | No |
| Resume | | | Yes | | | | No |
| End Round now | | Yes | Yes | Yes | Yes | | Yes |
| Close Zone early (BR) | | Yes | | | | | No |
| Hold Zone (BR) | | Yes | | | | | No |
| Start Final arena (BR) | | Yes | | | | | Yes |
| Undo Start Final arena (BR) | | Yes, until the Safe period starts | Yes, until the Safe period starts | | | | No |
| HQ entry | | Yes | Yes | Yes | | Yes | No |
| Arena death (BR) | | | | | Yes | | No |
| Change puller | | Yes | Yes | Yes | Yes | Yes | No |
| Revive | | Yes | Yes | Yes | Yes | Yes | Yes |
| Returned (DM) | | Yes | Yes | | | | No |
| Undo Returned (DM) | | Yes, until the next Rotation | Yes | | | | Yes |
| Confirm result | | | | | Yes | Yes | Yes |
| Broadcast | Yes | Yes | Yes | Yes | Yes | Yes | Yes (shows the Roster count) |
| Bonus Kill | | Yes | Yes | Yes | Yes | Yes | No |
| Import Namelist, Add entry, Edit name, Take photo, Dismiss flag | Yes | Yes | Yes | Yes | Yes | Yes | No |
| Ask again, Remove | Yes | Yes | Yes | Yes | Yes | Yes | Yes |

Cells for which the decisions are silent (End Round now while Paused or in the Final arena, Zone controls while Paused, Returned in Wrap-up, HQ entry in the Final arena) are listed in Open questions; the table shows the reading this spec takes.

### Namelist and Roster management

The Namelist is every person signed up for camp; the Roster is every claimed entry (see Domain model and Join flow). A Telegram account that has started the bot but claimed nothing does not appear on the panel.

The Namelist area lists every entry, Roster or not. Each row shows the entry's photo (or "no photo"), its Namelist name, and either the Telegram account that claimed it (Telegram name and username), "Portal" for a Portal player, or "not joined", plus any claim flag. A filter shows only the entries not joined. HQ desk rows, for Roster players, add their state in the running Round; their **Account** column shows the Telegram account, or "Portal".

- **Import Namelist** (CSV upload): a UTF-8 CSV with a header row and a `name` column; other columns are ignored. Each row whose name is new adds an entry with no photo and no claim. Rows that are empty, longer than 60 characters, or whose name matches an existing entry or an earlier row (ignoring case and spaces) are skipped and listed back to the GM. An import never changes or removes an existing entry, so it is safe to run again with a later sign-up export.
- **Add entry** (any time, including mid-Round): the GM types a name, for a late sign-up. Refused if it matches an existing entry, ignoring case and spaces; the refusal names the entry. The new entry has no photo until one is taken.
- **Edit name** (any time, including mid-Round): the GM types a new name for an entry. The same rule refuses a name held by another entry; the entry's own name in a new case or spacing is allowed. On success nobody is messaged. If the entry is claimed, the new name appears from the player's Hitman's next Target message, so a Hitman may hold the old name for up to one Rotation. Two people with the same name are told apart by a GM edit, such as adding a middle initial.
- **Take photo** (any time): opens the entry on the Registration desk page (below). Retaking replaces the photo; nobody is messaged, and the next Target message carrying that player uses the new photo.
- **Claim flag**: shown on an entry when an account was refused because the entry was already claimed (see Join flow, Wrong links): the refused account's Telegram name and username, and when. **Dismiss flag** clears it once HQ has checked. Ask again or Remove on the holder does not clear it; the GM dismisses it.
- **Ask again** (any time, any player state; confirm tap): unlinks the account from its entry and asks it to name itself again. It is a Remove (below) with the Ask again message instead of the Removed message. The entry is unclaimed at once, so its rightful owner can claim it. On a Portal player it asks "Cancel <name>'s Portal link? They will need to scan a new one.", and sends no message.
- **Remove** (any time, any player state; confirm tap; refused on the last living player of a Battle Royale Wrap-up, see Ring rules, as is Ask again): takes the player off the Roster at once and releases the claim. If they are in the ring, the ring is repaired as at a death (their Hitman inherits their Target; see Game engine rules). No Kill is credited and nothing is added to the death list. Kills they already made stay for that Round. In Battle Royale a Remove lowers the living count like a death, for the Final arena trigger and for the ring down to one. The removed player is told, with how to come back (see Message catalogue); a Portal player is signed out instead. There is no restore button: a removed player comes back by claiming an entry again, in the bot or with a new personal link, and is then a late joiner.
- There is no control to delete a Namelist entry. An entry for someone who never came stays unclaimed and harmless.
- **Roster check** (advised, not enforced): before a Round a GM looks over the Namelist for open claim flags, Roster players with no photo (a joker on an absent camper's entry has none), a Telegram name that does not fit its Namelist name (a Portal player has none: check the photo), and who has not joined. Nothing stops a Round starting unchecked.

### Registration desk

A phone page in the admin panel, behind the same passcode, used on registration day and later for retakes and late sign-ups.

1. **Find**: a name search on the Namelist, matching as the GM types on any part of the name, ignoring case, accents, punctuation and spaces at the ends. Each match shows its photo (if any) and whether it is claimed. "Add entry" is offered here too.
2. **Take photo**: a file input for images, which on a phone offers the camera or the photo library. The page shrinks the picture in the browser to at most 800 pixels on its longest side, as a JPEG at quality 0.8 (typically under 150 KB), shows it, and saves it on a tap. The service refuses a file over 700 KB or not a JPEG. Picking from the library is how photos taken while the service was down are uploaded later.
3. **Join link**: once the photo is saved (or straight away, for an entry with no photo), the page shows the entry's join link as a large QR code. The player scans it with their phone camera and taps Start. The page shows "Joined as <Telegram name>" once the claim lands (it polls like the rest of the panel). For an entry already claimed it shows the holder instead of the QR code.
4. **No Telegram?** swaps the join link for the entry's personal link, with a button back. Once they join, the page shows "Joined on the Portal", and offers **Show sign-in link**: their new personal link (joining replaced the one they joined with), for a player who lost the page or changed phone.

There is no step that forces a photo: a GM can show the join link for an entry with no photo, and a player can claim one by name search.

### Round setup

Shown when the state is No Round. The form is prefilled with the last Round's settings of the same mode.

- **Mode**: Deathmatch or Battle Royale.
- **Both modes**: the Rotation length in minutes, 1 to 15.
- **Deathmatch fields**: time limit; Top ring size (default 10, with a hint that 0 is off) and split threshold (default 20).
- **Battle Royale fields**: an ordered list of Zones, each a typed name plus the Rotation number it closes on; the living count that triggers the Final arena; the Final arena's name (a typed place name). Battle Royale has no time limit.
- Start checks the Rotation length first, in both modes, and refuses with "The Rotation length must be a whole number of minutes from 1 to 15." Deathmatch then checks the time limit, then refuses a time limit that is not longer than the Rotation length with "The time limit must be longer than the Rotation length."
- The confirm step names the length: "Start a Deathmatch Round of 30 minutes, 3-minute Rotations, with 24 players on the Roster?"
- The length cannot be changed once the Round has started; nothing else on the panel or the board shows it.

### Start Round

- One button. The confirm step shows the mode and the Roster count.
- Refused while a Round is running (including Wrap-up), and when the Roster has fewer than two players. The refusal says why.
- A Battle Royale Start with fewer than three players on the Roster is refused first, with "Battle Royale needs at least three players on the Roster; it has 2."
- A Battle Royale Start is also refused when the living count that triggers the Final arena is at or above the Roster count, with "The living count that triggers the Final arena must be below the Roster count, which is 24."
- A Deathmatch Start is also refused when the Top ring size is 1, negative or not a whole number, or when the size is above 0 and the split threshold is below size + 2.
- On confirm, Rotation zero fires at once. There is no scheduled start and no countdown.
- Every Round starts with every Roster player alive, Kills at zero and a fresh ring. Only the Roster carries over from earlier Rounds.

### Pause and Resume

- **Pause**: offered In play and in a Safe period. Not offered in the Final arena or Wrap-up, where the clock is already stopped. On press: the clock halts, nobody has a Target, no scan is accepted, every player gets a Pause message and the TV board shows "PAUSED". HQ entry, Change puller and Revive stay open. When there are Portal players on the Roster, a line beside the button says so, for example "6 Portal players won't be buzzed: whistle". It adds no confirm step.
- A Pause is always a GM's decision; the system never pauses itself. Rule of thumb for GMs: an outage shorter than one Rotation is played through; longer, GMs whistle a freeze.
- **Resume**: offered while Paused. It shifts a Deathmatch time limit (and Battle Royale Zone closures, which sit on Rotations) by the paused time and starts a fresh Rotation at once. A Pause during a Safe period resumes into a full fresh Safe period Rotation. Next to the Resume button the panel advises entering any paper log first; it does not block Resume.

### End Round now

- Offered while the Round is in play in any form (In play, Paused, Safe period, Final arena); confirm tap.
- Puts the Round into Wrap-up. A Deathmatch Round ended early ranks by the Kills recorded. A Battle Royale Round ended early has no winner.
- There is no void. Whether an early-ended Round's result counts, or the Round is replayed, is the GMs' call outside the system.

### Zone controls (Battle Royale)

The Zones area lists every Zone in order, with the Rotation it closes on, closed Zones struck through, and the next Zone to close marked when its warning is out.

- **Close Zone early** (the next Zone to close): its warning goes out at the next Rotation and its closure at the one after. Never instant. Does nothing if that Zone's warning is already out.
- **Hold Zone** (the next Zone to close): each press pushes that closure and every later one back by one Rotation. No cap. Holding the last Zone delays the Final arena.
- **Start Final arena**: confirm tap. Behaves like the living-count trigger: the Safe period starts at the next Rotation and the Final arena at the one after; remaining Zone closures are skipped (see Game engine rules). Undoable until the Safe period starts. It is the way past a held schedule.

### HQ desk: search and player rows

- **Search**: matches Roster players as the GM types, on any part of the name, ignoring case, accents, punctuation and spaces at the ends. Every match is a row with the photo, the full name and its state. The photo tells the GM which match is the person in front of them; failing that, the player can read their own Roster name off their phone.
- **Player states shown**:
  - alive;
  - dead (in Deathmatch shown as in Jail until Returned; in Battle Royale an NPC). A scanned death shows how and when, e.g. "scanned by Ana, 21:42", so a GM seeing a scanned player at the desk does nothing;
  - waiting: a Deathmatch player marked Returned, or a late joiner, who joins the ring at the next Rotation;
  - waiting for the next Round: a late joiner in Battle Royale or in any Wrap-up.
- **Action per row**: Enter death (alive players), Returned (dead Deathmatch players), Revive (dead players), Bonus Kill (every player in this Round, any state but removed), plus Edit name, Ask again and Remove.
- **Kills per row**: in a running Round, each player in it shows their Kill count, with the Bonus Kills part beside it when there is one ("5 Kills, 2 bonus").
- **Death list**: this Round's deaths, newest first. Each shows the dead player, the puller (or "no Kill"), the time, and the source: "scan", "HQ" or "arena". Each has Change puller (except arena deaths, which never carry a Kill).

### HQ entry

The fallback way a death enters the system, used when the Hitman's scan could not happen.

1. The GM finds the dead player by name and presses Enter death.
2. Refused, with the reason shown, when the player is already dead, is a Deathmatch player marked Returned and waiting at HQ, or no Round is running.
3. The panel asks "Who pulled them?". Nothing is preselected. The choices are:
   - the dead player's Hitmen of the current Rotation and the two before, each labelled with its Rotation (a player who was their Hitman at any point in those Rotations, including by inheriting them);
   - "someone else": a search of the whole Roster, for paper-log entries older than that;
   - "no Kill": the death is recorded with nobody credited (e.g. a death the Night Guard gives a player caught in a closed Zone).
4. The pick is not checked against past Targets, and the puller may be dead by now.
5. On save: the death is recorded with source "HQ", the Kill (if any) is credited to the puller, and the ring is repaired as it stands at entry. The messages are the same as a scan's (see Message catalogue): the dead player gets the death message, the credited puller gets "Kill recorded", the dead player's current Hitman gets the inherited Target at once.
6. HQ entry stays open in a Pause, a Safe period and Wrap-up, for pulls made before play stopped; the puller is credited.

### Arena death (Battle Royale)

In the Final arena a GM taps each dead player on the panel. No puller is recorded and no Kill is counted. The death appears in the death list with source "arena".

### Change puller

- Offered on any scanned or entered death of the current Round until Confirm result. Not offered on an arena death, which never carries a Kill.
- The GM picks a new puller from the same choices as HQ entry, including "no Kill".
- Moves or removes the Kill credit only; the ring is not touched. The old and the new puller are both told (see Message catalogue).
- Once a Deathmatch player is marked Returned, Change puller to "no Kill" is the only fix left for that death.

### Revive

- Offered on a player who is currently dead, in either mode, until Confirm result. Not offered once a Deathmatch player is marked Returned.
- Deletes the player's current death and its Kill. The player is told they are alive, and that a Target comes at the next Rotation only when that Rotation will deal one, and rejoins the ring then. The old ring is not rebuilt: the Hitman who inherited a Target keeps it until then.
- In a Battle Royale Wrap-up reached because the ring was down to one, reviving the last death puts the Round back into play at a fresh Rotation, or into a full Safe period if play had stopped in one or that Rotation starts it.

### Returned (Deathmatch)

- A Returned button on each dead player of a Deathmatch Round.
- A tap puts the player in the ring at the next Rotation; the bot tells them to wait at HQ for their Target. The system does not track the Jail.
- A mistaken tap can be undone until that Rotation fires.

### Wrap-up and Confirm result

- Wrap-up starts when a Deathmatch Round reaches its time limit, when a GM presses End Round now, or when a Battle Royale ring is down to one outside the Final arena.
- In Wrap-up nobody has a Target and every scan is refused. HQ entry, Change puller and Revive stay open for pulls made before play stopped. The bot tells everyone time is up and to report to HQ if they were pulled.
- **Confirm result** (Wrap-up or Final arena; confirm tap): ends the Round and locks it. The result is announced on the bot and the TV board: the top Kills in Deathmatch; in Battle Royale the winner (the last player alive), or no winner if it was ended early. In the Final arena this is the button that confirms the winner.
- After Confirm result nothing about that Round is editable and it cannot be reopened. The state returns to No Round and its result stays viewable on the panel.

### Broadcast

A one-way message from the GMs to every player, for a side quest or any other notice.

- The GM types the text and presses Send; one confirm tap shows how many players it goes to ("Send to 47 players?"). It goes to Everyone: the whole Roster at the time, in any state, including dead players, NPCs and players not in the Round. When there are Portal players on the Roster, the confirm step shows the same whistle reminder as Pause.
- Allowed in every state, with or without a Round.
- Refused when the text is empty (after trimming spaces) or over 4000 characters (Telegram's limit is 4096, with room for the first line).
- Sent through the send queue like any broadcast, and to Portal players' pages. Apart from a Portal player's message list it is not stored; it is not shown on the TV board, and cannot be taken back once sent. Players' replies are not shown on the panel.

### Bonus Kill

Kills a GM awards by hand, for example once a GM on the ground has seen a side quest done.

- On a player's row: an amount and Save. The amount is a whole number from −10 to 10, not 0; a minus amount takes back a mistaken award. One player per award.
- Allowed while a Round is running, in every phase before Confirm result (In play, Paused, Safe period, Final arena, Wrap-up), in both modes.
- The player must be in this Round, in any state but removed: alive, dead, an NPC, or waiting. Refused, with the reason shown, for a Roster player not in this Round, a removed player, or no Round running.
- A minus amount is refused if it would leave the player with fewer Kills than the death records credit them, so a take-back never removes a real Kill ("Only 2 Bonus Kills to take back.").
- It changes the Kill count only: no death record, no ring change, no Target. The board, the result and the Top ring split at the next Rotation all see it. In Battle Royale it never decides the winner, and after the Safe period starts it still changes the frozen count, as HQ corrections do.
- The player is told, with their new running count (see Message catalogue).
- A second GM's stale press is not detected: two GMs awarding the same player both count. Take one back.

### Late joiners

Shown on the Roster as waiting. A player who finishes joining during a Deathmatch Round enters the ring at the next Rotation. During a Battle Royale Round, or during any Wrap-up, they wait for the next Round. The bot tells them which.

### Several GMs at once

- All panels act on the same state. There is no locking and no "someone else is editing" notice.
- **Same death twice** (two HQs, or an HQ and a scan): first write wins. The second is refused with the existing record shown; the GM uses Change puller if the first was wrong.
- Every other control follows the same rule (proposed): it is accepted only if the Round and the player are still in the state the control requires, so a second GM's stale press is refused with the current state shown rather than applied twice (e.g. a second Pause, a second Confirm result, Revive on a player already revived).

## TV board (provisional)

A normal web page, open full screen on a laptop plugged into the TV. Read-only; it needs no input.

### Layout regions

Clock-first layout:

1. **Top strip**: the mode name; in Battle Royale, the Zone list.
2. **Main area (left, larger)**: from top to bottom, the announcement slot, the Rotation timer, and the timer caption ("until the next Rotation", "until the Final arena", or "clock stopped"). The timer is the biggest thing on the board and stays in the same place and size in every state. The announcement slot is reserved space above it: an announcement never moves or shrinks the clock and never covers the screen.
3. **Side column (right)**: in Battle Royale the count alive ("23 of 40 alive"); the top 8 players by Kills, each name with its Kill count, headed "Top Kills" and marked "final" once the scoreboard is frozen.
4. **Deathmatch**: the time left in the Round is shown beside the Rotation timer.

### Never shown

- Any dead, jailed, waiting or NPC status against a name.
- Who was killed. There is no Kill feed. (If one is added later, it reads "Mei made a Kill", never the victim.)
- Who is hunting whom.
- The whole Roster: only the top 8 by Kills.
- The names of Final arena survivors: only their count.
- Any registration photo.

### By Round state

| State | Announcement slot | Timer | Side column and extras |
| --- | --- | --- | --- |
| In play | empty, or the current Zone announcement | counts down to the next Rotation | top 8 Kills; DM: Round time left; BR: count alive, Zones |
| BR closure warning Rotation | "<Zone> closes at the next Rotation" | counts down | the Zone is highlighted as next to close |
| BR closure Rotation | "<Zone> is CLOSED", with the Zones still open | counts down | the Zone is struck through |
| Paused | "PAUSED" | stopped, caption "clock stopped" | unchanged |
| Safe period | Safe period: no Kills, everyone to the Final arena | counts down to the Final arena | scoreboard marked final; all Zones struck through |
| Final arena | Final arena: <arena name>, no Targets | shown stopped | count of survivors; scoreboard final |
| Wrap-up | "Round over, results soon" | stopped | scoreboard as recorded |
| Result confirmed | DM: the top Kills / winner; BR: the winner, or no winner | stopped | scoreboard marked final |

- The Kill scoreboard freezes when a Battle Royale Safe period starts (arena pulls are not Kills) and at the end of any Round. "Final" marks that freeze. The board always shows the recorded Kill counts, so a Kill credited afterwards by HQ entry or Change puller for an earlier pull still appears.
- Exact announcement wording follows the bot's message set (see Message catalogue).

### Rotation timer

The server gives the board the end time of the current countdown (next Rotation, or the Final arena during a Safe period) as an absolute time, and the browser counts down to it locally. The board re-fetches every few seconds. Proposed: the response also carries the server's current time, and the browser corrects for the difference with its own clock, so a TV laptop with a wrong clock still shows the right time.

### Connection loss

If a re-fetch fails, the board keeps counting down from the last end time it got and shows a "connection lost" mark. When a fetch succeeds again, the mark clears and the board updates by itself, with no reload by hand.

## Architecture

Technical choices, not game rules: not provisional.

### One service

- One TypeScript process holds the Telegram bot, the Portal, the admin panel and the TV board, deployed to Google Cloud Run in region `us-west1`.
- Pinned to exactly one instance (minimum and maximum one), so the Rotation clock runs in-process. Google can still briefly run a second one, for example during a deploy; the guard below stops both firing the same Rotation. The instance is always on for the night and for any deployed test run, and scales to zero otherwise. Always-on must keep CPU allocated between requests, since the clock runs with no request in flight.
- Deployed and working from registration day (day 1 of camp), not only on the night: the desk page and joining need it. No Round runs before the night, so between registration day and the night the service may scale to zero (maximum still one); a webhook call or a page load wakes it.
- Suggested libraries: grammY for the bot, Hono for the web server.
- Expected to stay inside Google Cloud's free tier; the current free-tier figures have not been checked.

### Bot transport

- One bot token. Webhook on Cloud Run; long polling on localhost.
- Running locally takes the bot away from the deployed service until the next deploy or restart re-registers the webhook. Nobody runs localhost during a deployed test or on the night. The deployed service registers its webhook at startup.

### Web pages

- A React app built with Vite. The service serves its static files, so there is still one deployable.
- Three entry points: the admin panel (passcode), which includes the Registration desk page; the TV board; and the Portal (`/play`), signed in by the personal link.
- Photos reach the panel through one passcode-guarded route per entry that returns the JPEG, with the photo's time in the URL so the browser caches it until a retake. Rows load them lazily. The Portal has its own photo route, which gives a player only their own photo or their present Target's, and is never cached.
- No WebSockets: they cost the same and Cloud Run cuts connections at 60 minutes. All three pages poll (see Live updates).

### Rotation clock and timed work

- The clock is computed from stored times, never kept only in memory, so a restarted instance resumes on the original Rotation grid.
- A Rotation is due when the grid says so. A Resume re-anchors the grid at the Resume time.
- Rotations missed while the service was down collapse into one reshuffle on boot.
- Everything that happens on a Rotation (reshuffle, waiting players joining, Zone warnings and closures, Safe period and Final arena transitions) is done by one Rotation step (see Game engine rules). Deathmatch Wrap-up is due at the stored Round end time.

Pseudocode for the driver, run on a short in-process tick (proposed: every second) and once at boot:

```
ROTATION_MS = 5 * 60 * 1000
// end check first: no tick fires at or after the Round end, even when both fall on the same instant
if round.mode == Deathmatch and round.state == In play and now >= round.endsAt:
    enterWrapUp()
else if round.state in (In play, Safe period):
    due = round.anchorRotation + floor((now - round.anchorAt) / ROTATION_MS)
    if due > round.currentRotation:
        runRotationStep(due)            // one step, even if due - currentRotation > 1
    nextRotationAt = round.anchorAt + (due - round.anchorRotation + 1) * ROTATION_MS

on Resume:
    round.endsAt += now - round.pausedAt
    round.anchorAt = now
    round.anchorRotation = round.currentRotation + 1
    runRotationStep(round.anchorRotation)   // fresh Rotation at once
```

- Proposed guard: a Rotation step commits in a Firestore transaction only if the stored `currentRotation` is still below `due`. During a Cloud Run redeploy the old and new revisions briefly overlap; the guard stops both firing the same Rotation.

### Message sending

- Messages to players on Telegram go through one in-process send queue paced within Telegram's rate limits, so a whole-Roster broadcast (up to 50 messages) arrives within a few seconds. Sends start 40 ms apart, also after a slow check, without waiting for Telegram's replies; a player's next message waits for the reply to their last, so each player's messages stay in order. A 429 holds the whole queue. A player's unsent code is dropped when a newer one is queued. Messages to Portal players never enter it: they go to the Portal message store (`portalMessages`), so neither can delay the other.
- A scan or code request that fails on the service's side is answered with "Didn't go through" (see Show my code refusals), so the player tries again.
- Logs hold only the reason of a Telegram error, never the error object: it carries the message (a Target's name) and the URL (the bot token).
- Target messages: after a restart or a failed send, the bot re-sends the current Target to every player not yet sent this Rotation's, and drops older unsent ones. It does the same about 10 seconds after it sees a new Rotation, in case the instance that applied it died before sending. This needs a per-player record of the last Rotation whose Target message was delivered. Portal players are skipped.
- **Photos.** A queued message may name the Namelist entry whose photo it carries. When it goes out, the queue looks up that entry in the service's in-memory copy of the Namelist (see Live updates):
  - entry has a stored `photoFileId`: `sendPhoto` with that `file_id`, the text as caption, `protect_content` on;
  - entry has a photo but no `file_id` yet: read `photos/{entryId}`, upload the JPEG with `sendPhoto`, and store the returned `file_id` on the entry, unless the photo was retaken meanwhile;
  - no photo, or text over 1024 characters: `sendMessage`, as without photos.
  - A `sendPhoto` refused with 400 (bad request) clears the entry's `photoFileId` and sends the same message at once as text. Every other failure (blocked bot, 429, network) follows the existing rules, unchanged.
- The rest of the send rules (pacing, Target re-sends, holding back a Target in a Pause or after a later Rotation, retries) do not change. The check that holds back a Target has 3 seconds; when it fails or takes longer, the message goes. A held-back or failed Target message falls back to its text without the Target exactly as before, and that fallback is never a photo.

### Datastore

- Firestore in `us-west1`. Its location cannot be changed after creation, so settle the region before the real database is created.
- The Firestore emulator on localhost (needs Java).
- **Photos are stored in Firestore, one document per Namelist entry** (`photos/{entryId}`), not in a Cloud Storage bucket ([ADR 0004](../../docs/adr/0004-photos-stored-in-firestore.md)). A shrunk JPEG is well under Firestore's 1 MiB document limit; it needs no new Google Cloud resource, client library or local emulator; and deleting it after camp is deleting one collection. The photo document is never read inside a command's transaction: those read `players`, and the photo is kept out of every document they read.

### Proposed data model

Proposed, minimal. It stores what the decided behaviour needs; the rules themselves are in Game engine rules and QR token mechanics.

`namelist/{entryId}`: one document per Namelist entry, with a Firestore auto-ID. Small: no photo bytes.

| Field | Purpose |
| --- | --- |
| `name` | Namelist name, from the import, Add entry or Edit name |
| `nameKey` | name lowercased with spaces removed and accents composed (Unicode NFC), for the uniqueness check; one stored before ticket 56 may be decomposed, so it is composed when compared |
| `claimedBy` | the player ID that claimed it: a Telegram user ID, or `web-<entryId>` for a Portal player; or null |
| `photoAt` | when the current photo was saved, or null for no photo |
| `photoFileId` | Telegram's `file_id` for the current photo once sent, or null. Cleared by a retake |
| `claimFlags` | refused claims not yet dismissed: `{at, telegramName, username}` each |
| `portalKey` | the secret in the entry's personal link, or null; missing means null. Replaced when the player joins, cleared by Ask again and Remove. Never logged or shown on the panel |

`photos/{entryId}`: the registration photo of one entry, written by Take photo, replaced by a retake.

| Field | Purpose |
| --- | --- |
| `jpeg` | the shrunk JPEG, as bytes. The unaltered source: any future altered version is stored beside it, never over it |
| `takenAt` | equals the entry's `photoAt` |

`players/{playerId}`: one document per Telegram account or Portal player that has claimed an entry. The player ID is the Telegram user ID, or `web-<entryId>` for a Portal player (see Domain model).

| Field | Purpose |
| --- | --- |
| `chatId` | where the bot sends messages; null marks a Portal player |
| `entryId` | the claimed Namelist entry, or null after Remove or Ask again |
| `name` | a copy of the entry's name, kept in step by Edit name in the same transaction, so a command's transaction does not read the Namelist. Kept after Remove for result lines |
| `telegramName`, `username` | the account's Telegram first and last name and username at claim time, for the panel; `Portal` and null for a Portal player |
| `onRoster` | true from the claim until Remove or Ask again |
| `joinedAt` | when the entry was claimed |

A claim is one transaction: it reads the entry and the account's player document, refuses if either is already claimed, writes `claimedBy` and the player document, and writes any participant the Round state needs (see Join flow). Remove and Ask again clear `claimedBy` and `entryId` and set `onRoster` false in the same transaction as the ring repair. The bot's name search runs on the in-memory copy of the Namelist (see Live updates); the claim's transaction is what decides.

`rounds/{roundId}`: one document per Round, holding everything the TV board needs so a board read is one document.

| Field | Purpose |
| --- | --- |
| `mode` | Deathmatch or Battle Royale |
| `settings` | DM: `timeLimitMinutes`. BR: `zones` (ordered `{name, closesOnRotation}`), `arenaTriggerCount`, `arenaName` |
| `state` | In play, Paused, Safe period, Final arena, Wrap-up, Ended |
| `startedAt`, `endsAt` | Round start; DM end time, shifted on each Resume |
| `anchorAt`, `anchorRotation`, `currentRotation` | the Rotation grid (see the driver above) |
| `pausedAt` | set while Paused |
| `zones` | BR: per Zone the effective closing Rotation (after early closes and holds), `warned`, `closed` |
| `arenaRequestedAt` | BR: set by Start Final arena or the count trigger, cleared by undo |
| `ring` | ordered array of player ids; each hunts the next |
| `wrapUpReason` | time limit, end Round now, or last alive |
| `result` | written at Confirm result: DM ranking, or BR `winnerId` or none |
| `board` | denormalised: top 8 `{name, kills}`, count alive and total, scoreboard frozen flag, current announcement |

`rounds/{roundId}/participants/{playerId}`: one per player in the Round, by the same player ID.

| Field | Purpose |
| --- | --- |
| `state` | alive, dead, waiting (Returned or late joiner, joins at next Rotation), removed |
| `returnedAt` | DM: set by Returned, cleared by undo |
| `kills` | running Kill count: moved by one with each death record, Change puller and Revive, and by the amount of each Bonus Kill |
| `recentHitmen` | `{hitmanId, rotation}` entries for the current Rotation and the two before, for the HQ entry choices |
| `targetSentRotation` | last Rotation whose Target message was delivered, for the re-send rule; not recorded for a Portal player |

`rounds/{roundId}/deaths/{deathId}`: one per recorded death. Revive deletes it.

| Field | Purpose |
| --- | --- |
| `playerId` | the dead player |
| `pullerId` | credited Hitman, or null for "no Kill" and arena deaths |
| `source` | scan, HQ or arena |
| `recordedAt`, `rotation` | time and Rotation of recording |

`codes/{token}`: the one-use QR tokens; fields as QR token mechanics needs (owner, Hitman at mint time, minted time, used).

`portalMessages/{playerId}`: a Portal player's last 20 messages, `{ messages: { at, text }[] }`. Its own collection, so that no command's transaction reads it.

`config/current`: `currentRoundId`, `lastSettings` per mode for prefilling the setup form, and `commandIds`, the IDs of the last 50 commands to commit. A command whose commit reply was lost finds its own ID there when it retries, even when others committed in between, so it is not applied twice and its messages go out once.

Every write that a rule guards (a death, a Revive, a Returned, a Round control) runs as a Firestore transaction that re-checks the guard, which is how first write wins holds even across a redeploy overlap. Within one instance these commands run one after another, since each reads the whole Game and two at once would conflict; a command waits at most 10 seconds for the ones before it.

### Local run

- The same process runs on localhost with the Firestore emulator and the bot on long polling.
- The local dev rehearsal runs this way (see Testing and rehearsal).

### Configuration and secrets

None of the names or storage below is decided; this is the proposed set.

| Setting | Notes |
| --- | --- |
| Telegram bot token | secret |
| Admin passcode | secret; the one shared GM passcode |
| Webhook secret | secret; checked on every webhook call so only Telegram can post updates |
| Public base URL | used to register the webhook on Cloud Run, and to make every Portal link, on localhost too |
| Transport | webhook (Cloud Run) or polling (localhost) |
| Firestore project, or emulator host | emulator on localhost |

Secrets are not committed. Proposed: Cloud Run environment variables backed by Secret Manager; a git-ignored `.env` on localhost.

## Live updates

- **TV board**: decided. It re-fetches every few seconds (proposed: 3 seconds) and counts the timer down in the browser from a server-given end time. No WebSockets.
- **Admin panel**: not decided. Proposed: the same polling as the TV board (every few seconds), plus an immediate refresh after the GM's own action, so that a second GM's change shows within seconds and a refusal ("already dead: scanned by Ana, 21:42") always reflects the latest state.
- **Portal**: the same polling every 3 seconds, only while the page is visible, and at once when it becomes visible.
- Proposed, to keep reads cheap: the service keeps a Firestore listener on the current Round's documents, `players`, `namelist` and `portalMessages`, and serves all three pages from that in-memory copy, so each poll costs no Firestore reads and the copy stays right whichever instance wrote. The send queue reads photo `file_id`s from the same copy. Nothing listens on `photos`: a photo is read only when the panel or the Portal asks for it or when it is first uploaded to Telegram.

## Operations on the night (provisional)

### Hard dependencies

- **Internet is a hard dependency.** The system is cloud-hosted, because players' phones need Telegram, or the Portal, whatever is hosted.
- Players reach Telegram and the Portal on their own mobile data. Venue Wi-Fi only carries the HQ laptops and the TV. That gives three failures:
  - **venue link down**: HQ and the TV are blind, the field plays on normally;
  - **service down**: everyone is blind; no scans, no messages, no panel, no Portal;
  - **Telegram down, service up**: Portal players play on; a code for a Hitman on Telegram goes to HQ.
- HQ laptops fall back to a phone hotspot.
- **Registration day depends on the service too**: the desk page, photo upload and joining all need the deployed service and internet at the desk (see Registration day).

### Deployment

- Deploy the single service to Cloud Run before registration day, with a maximum of one instance. Before the night, set always-on (minimum one). Check the instance count is one. Google can briefly run a second instance.
- The deployed service registers the Telegram webhook at startup.
- Do not run a localhost copy against the real bot token on the night: it takes the bot away from the deployed service.
- Do not redeploy during a Round. If it cannot be avoided, the design limits the harm: the clock resumes on its grid, Target re-sends cover missed messages, and the board reconnects by itself.

### Before camp

- Export the sign-ups as a CSV with a `name` column and import it on the admin panel. Read the skipped-rows list: fix true duplicates (two people with one name) by adding each by hand with a distinguishing name.

### Registration day

- The desk needs one or more phones with the admin panel open on the Registration desk page, on mobile data (or venue Wi-Fi if it reaches the desk), and the players' own phones, with Telegram or, failing that, a browser.
- For each person: find their entry, take the photo, save, and have them scan the join link and tap Start. Check the page shows them joined. If they are not on the Namelist, Add entry first.
- A person with a phone but no Telegram: press **No Telegram?** and have them join on the Portal. Check the page says "Joined on the Portal", and tell them to keep the page open and look at every Rotation.
- A person without their phone: take the photo anyway. They join later by typing their name in the bot, or by scanning their join link or personal link at HQ.
- **If the service or the desk's internet is down**: take each photo with the phone's own camera app, in the queue order, and write the names down in the same order. When the service is back, upload each from the photo library on the desk page against its entry. Players join later by name search; a GM can show a join link from the desk page at any time. A player whose photo is never uploaded plays with a name-only Target.

### Before each Round

- Do the advised Roster check (see Admin panel): open claim flags, Roster players with no photo, Telegram names that do not fit their Namelist names (a Portal player has none: check the photo), and who has not joined. Fix wrong links with Ask again.
- Check the setup form (prefilled from the last Round of the same mode): time limit for Deathmatch; Zones, closing Rotations, arena trigger count and arena name for Battle Royale.
- Check the TV board is showing and connected.
- When there are Portal players on the Roster, agree who whistles. The whistle means "stop and look at your phone": for a Pause, a Zone warning and closing, the Safe period, the Final arena and the end of play. A GM watching the TV board gives it for the events nobody presses a button for.
- Start, and read the confirm step's mode and Roster count before confirming.

### Service outage procedure

1. Play on for an outage shorter than one Rotation. If it runs longer, GMs whistle a freeze. With the service down, the whistle is the only signal.
2. Pulls during the outage still count, but only on the Target the Hitman was last sent. The dead player walks to HQ.
3. HQ writes each death on the paper log: dead player and puller (or "no Kill").
4. Scans made during the outage are not trusted: when Telegram re-delivers them, the bot refuses any scan whose tap is more than 30 seconds old (see Scan refusals). The paper log is the only record for the outage.
5. When the service is back (Cloud Run restart, or a redeploy):
   - the Rotation clock resumes on its original grid; Rotations missed while down collapse into one reshuffle on boot;
   - the bot re-sends the current Target to every player on Telegram not yet sent this Rotation's, and drops older unsent ones; a Portal page shows the current Target by itself;
   - the TV board reconnects by itself.
6. If GMs froze play, a GM presses Pause on the panel so players get the Pause message and the board shows "PAUSED". Whistle for the Portal players.
7. Enter the paper log through HQ entry, one death at a time, picking the puller from recent Hitmen or "someone else" for older pulls. A late entry removes the dead player from the ring when it is entered; a Hitman sent that dead player meanwhile loses that Rotation.
8. Press Resume. The panel advises entering the paper log first but does not require it.
9. If the Round cannot continue, use End Round now. There is no void.

### Venue-link drop procedure (service fine)

1. No Pause. The field plays on and scans keep working.
2. HQ moves its laptops to a phone hotspot. While HQ is offline, it logs deaths on paper.
3. The TV keeps counting down from the last end time it got and shows "connection lost".
4. When HQ is back online, enter the paper log through HQ entry. First write wins: a death already recorded by a scan is refused with the record shown, and the GM moves on.

### Photos and privacy

- **Consent is an assumption.** This spec assumes the camp's sign-up consent covers photographing campers for the game, storing the photos in the project's Google Cloud project until after camp, showing them to GMs on the panel, and sending each to the players who draw that camper as a Target, on Telegram or on a web page (the Portal), where saving cannot be blocked. The camp organisers must confirm it before registration day (see Open questions).
- Who sees a photo: anyone with the admin passcode, and every player sent that camper as a Target. The TV board never shows one.
- Target photos are sent with `protect_content`, so they cannot be forwarded or saved in Telegram; a screenshot is still possible. That is Telegram's protection only: on the Portal a photo can be saved.
- Telegram keeps its own copies: every photo sent stays in the recipients' chats and on Telegram's servers. The service cannot delete them after camp (`deleteMessage` works only within 48 hours).
- **After camp** (manual, within one week of the night): delete the whole Firestore database. Deleting only `photos`, `namelist`, `players` and `portalMessages` is not enough: the Deathmatch results under `rounds` hold names. Also delete the logs, and the photos kept in the GMs' browsers. The steps are in the deploy runbook ([ticket 40](issues/40-cloud-run-deploy.md), After camp).

## Testing and rehearsal

### Local dev rehearsal

There is no organised rehearsal with GMs or stand-in players. The developer runs a local dev rehearsal on a localhost instance and owns its timing, phones and drill order. Its checklist is `.scratch/night-game/test-checklist.md`, to be run in order. It needs four Telegram accounts (one on an Android phone) and the admin panel and TV board open; its section 6, on the Portal, needs one iPhone and one Android, and is run with [the two-phone check](../web-portal/issues/08-two-phone-check.md). It covers:

1. **Android phone, first**: the camera scan of a code opens Telegram and records the Kill; a scan in the dark at a dimmed screen; whether a screenshot of the code is blocked; whether a Target's name or photo shows on the lock screen (also on an iPhone; Telegram spoiler formatting on the name, and `has_spoiler` on the photo, are the fallbacks). If the Android scan fails, the Mini App scanner has to be built.
2. **Namelist and joining**: CSV import with a duplicate and an empty row skipped; on a phone, Take photo with the camera and from the library, and the saved photo upright and small; join link scanned and claimed with no typing; name search with one, several, too many and no matches; Is this you? with and without a photo, Yes and No; a second claim of a claimed entry refused and flagged, then dismissed; Ask again freeing the entry for its owner; Add entry; Edit name to a taken name refused.
3. **Deathmatch Round**: Round start and the board, a Rotation after one Rotation length, Target messages with a photo and, for a player with none, by name only; a retake showing in the next Target message; a scan Kill sent as two messages (Kill, then the new Target with its photo) and its board update, every scan refusal, Returned, HQ entry with a puller and with "no Kill", Change puller, Revive, two GMs entering the same death at once, Pause and Resume, a late joiner, Remove, time limit into Wrap-up, Confirm result locking the Round.
4. **Battle Royale Round**: Roster carries over and Kills do not, Zone warning and closure, a permanent death with no Returned button, a late joiner told to wait for the next Round, Safe period, Final arena with GM-recorded deaths, Confirm result naming the last player alive.
5. **Cloud Run**, on the deployed service: reply after idle, three Rotations firing on time with nothing touched, a redeploy mid-Round, with test accounts only (next Rotation on time, no missed or doubled Target messages, board reconnects, Kills kept), instance count exactly one, a 50-message burst of Target photos sent by `file_id` arriving within a few seconds, the passcode working on the real URL, the desk page taking and saving a photo on a phone over mobile data, and the Portal over HTTPS: joining over mobile data, the screen staying awake, a scan each way.
6. **Portal**: joining and signing back in, Kills between the Portal and Telegram both ways, a dim screen, the whistle reminders, the page after 10 minutes in the background, a lost connection, a scan in a browser that is not signed in, and Ask again.

### Untested before the night

- The venue's internet, and the registration desk's.
- GMs' first use of the admin panel, which will be on registration day (the desk) and on the night (HQ).

### Automated tests

The decisions do not set a minimum for automated tests. See Open questions.

## Open questions

Each ends with the decision ticket that came closest.

### Game engine rules

1. **Resume numbering.** The rules say Resume "starts a fresh Rotation" and Zone closures "shift with it", and that a paused Safe period "restarts as a full Rotation". This spec reads that as: Resume fires the next Rotation number at once, except that a paused Safe period is replayed. Confirm, since the other reading (Resume replays the interrupted Rotation number) changes when Zones close. (Outage recovery; GM round controls.)
2. **Collapsed tick after a restart.** When several Rotations were missed, how are Battle Royale events in the skipped Rotations applied: Zone closures and warnings, a Safe period that should have started, a Final arena that should have started? (Outage recovery.)
3. **Schedule trigger timing.** When the last Zone's closing Rotation arrives, does the Safe period start on that same tick (closure folded into the Safe period announcement) or on the tick after? This spec does not fix it. (Battle Royale additions.)
4. **Zone setup validation.** Must closing Rotations be strictly increasing? Can two Zones close on the same Rotation? What is the earliest allowed (Rotation 1 gets its warning at Start)? Must the trigger count be at least two? (Battle Royale additions; GM round controls.)
5. **Confirm result in the Final arena when not exactly one player is living** (a simultaneous pull, or the GM tapping both). Does the GM pick the winner, or must exactly one be living? (Battle Royale additions.)
6. **Revive during the Final arena or the Safe period.** There is no next Rotation in the arena to rejoin at. Is a revived player a survivor at once? (Death registration at HQ; Battle Royale additions.)
7. **Revive reopening a Battle Royale Wrap-up.** The rule speaks of "reviving the last death". Does any Revive that brings the living count back to two qualify, or only the death that ended play? (GM round controls.)
8. **Scoreboard "freeze" at the Safe period.** HQ entry credits pullers for pulls made before the Safe period, while the scoreboard "freezes" when it starts. This spec reads the freeze as "no new pull is a Kill" and lets entered Kills and corrections still count. Confirm. (Battle Royale additions.)
9. **HQ entry on a Waiting player who is not Returned** (revived, or a Deathmatch late joiner). Only Returned players are explicitly refused. Such a player is nobody's Target, so any pull on them is a wrong pull. (Death registration at HQ.)
10. **Deathmatch ties and removed players in the result.** No tie rule is set for most Kills. Does a removed player's Kills keep a place in the ranking? (GM round controls; Outage recovery.)
11. **"End Round now" during a Pause and in the Final arena.** No restriction is stated, so this spec allows it in every running phase except Wrap-up. Confirm. (GM round controls.)
12. **Count trigger after a Revive.** If the count trigger is pending and a Revive lifts the living count above the trigger number before the next tick, does the Safe period still start? And if a GM undoes Start Final arena while the count condition holds? (Battle Royale additions; GM round controls.)

### Telegram bot

1. **Order of scan checks.** The checks in "Step 4: the checks, in order" are each decided, but not their order or the handling of an unknown token. The proposed order must be confirmed. (Scan refusals and code lifetime)
2. **Expiry timestamp.** Whether the 2-minute lifetime is judged at the tap (`date` field, as proposed) or at receipt. The difference is at most 30 seconds after the late check. (Scan refusals and code lifetime)
3. **Code for a player who is alive but not in the ring** (Deathmatch late joiner, Returned or revived player waiting for the next Rotation). They have no Hitman, so a code could never be scanned; under the "never mint a code that could never be scanned" rule it should be refused, but no wording exists. (Scan refusals and code lifetime)
4. **Final arena.** Scans and Show my code in the Final arena are refused (arena pulls are not Kills), but the settled refusal wording says "CEASEFIRE. Stand down for the time being, 47." to the Hitman and "Nobody is fair game right now" on Show my code, neither of which fits the arena. Wording needed for both phones and for Show my code. (Battle Royale additions, Bot message voice)
5. *Settled by ticket 54:* a "Not your Target" refusal now tells both phones that an earlier pull goes to HQ. (Scan refusals and code lifetime)
6. **Name of the code command** (prototypes used `/code`), and whether Show my code should also be a persistent reply-keyboard button so a player can find it in the dark without scrolling to the Joined message. (Join flow, QR scan mechanics)
7. **`/start` and free text from a player already on the Roster**, in each state: show their status, repeat the join confirmation, or ignore. Also whether a scanned `/start <token>` from someone not on the Roster should also start the join flow. (Join flow)
8. **Re-sending the current Target on request.** No command exists to see one's Target again after losing the message. (Bot message voice)
9. *Settled by [ADR 0003](../../docs/adr/0003-roster-from-namelist-with-registration-photo.md):* there is no retype after Ask again. Ask again unlinks the account, which rejoins with the ordinary Joined or Late joiner message. (Join flow, Same and unknown names)
10. **Namelist name validation**: this spec skips empty names and names over 60 characters at import, and trims spaces. Confirm the length cap, and what to do with emoji or odd characters in sign-up names. (Same and unknown names)
11. **Remove and inherited Target wording.** The Hitman of a removed (or asked-again) player gets their Target at once; the only wording ("New Target. Your last one is already down") speaks of a death. Confirm it or write a variant. (GM round controls, Bot message voice)
12. **HQ entry where the credited puller is also the current Hitman.** Two messages (Kill recorded at HQ, then Inherited Target) or one combined message like the scan's. (Death registration at HQ)
13. **Revive and the puller.** A Revive deletes the death and its Kill; whether the puller is told their Kill was removed (as on a Change puller) is not stated. Also whether an undone Returned tap messages the player. (Death registration at HQ)
14. **Resume variants.** What a player not in the ring (dead, NPC, waiting) gets on Resume (proposed: the first line only), and what everyone gets when a Pause during a Safe period ends (settled by ticket 54: the Resume line above the Safe period message). Also the message when a Revive in a Battle Royale Wrap-up puts the Round back into play at a fresh Rotation. (GM round controls, Outage recovery)
15. **Zone message edge cases**: a Rotation that carries both a closure and the next warning (order of lines), and whether a hold after a warning has gone out is announced or the warning simply repeats before the new closure. (Battle Royale additions, GM round controls)
16. **Ring of one in Deathmatch.** When a scan or entry leaves one player in the ring, their inherited Target would be themselves. What the bot sends is not decided. (Target assignment rules)
17. **Deathmatch result**: how many ranked lines the bot shows (the example shows three; the TV board shows eight) and how ties are shown. (Bot message voice, GM round controls)
18. **Deleting the code photo** after a Kill, cancellation or expiry (research suggests it; `deleteMessage` allows it within 48 hours). (QR scan mechanics)
19. **Lock-screen preview.** If the rehearsal shows the Target name or photo in notification previews, spoiler formatting on the name and `has_spoiler` on the photo are the fallbacks; untested on either platform. (Bot message voice, Rehearsal plan)
20. **Telegram rate limits and failed sends.** Neither the tickets nor the research state Telegram's send-rate limits for a 50-message Rotation burst (photos count like texts; the Bot FAQ's advice is about 30 a second), nor what to do for a player who has blocked the bot (sends will fail every Rotation; the "re-send unsent Targets" rule would retry them). A scan Kill now sends two messages to one chat back to back, inside Telegram's advised one a second per chat; a 429 is already waited out. (Outage recovery, Hosting and stack)
21. **Mini App scan time.** If the Mini App fallback is built, which timestamp the 30-second rule uses on that path (`web_app_data` message date, or server receipt of an `initData` post). (Scan refusals and code lifetime)
22. **Revised Handler voice.** Four points from the user's 2026-12-11 revision. `target` is lower case in three new lines ("here is your new target:", "a non-target", "Have your target show") while every other line writes Target; carried as written. The Join prompt and Ask again are the user's phrasing fitted to the Namelist by the agent; confirm or reword. The lines the revision does not list keep their old wording and do not say "47": the name-search replies, Already claimed, Already on the Roster, the Final arena refusals and the two "not in play yet" code refusals. "CEASEFIRE. Stand down for the time being" is also what a Hitman gets in a Wrap-up, when play will not start again. (Revised Handler voice)

### Admin panel, TV board, architecture and operations

1. **Admin panel live updates**: how the panel stays current is not decided; polling is proposed above. (Hosting and stack)
2. **Admin session**: how the shared passcode is kept between page loads (cookie, lifetime, logout) and whether it can be changed on the night. (Roster and onboarding)
3. **TV board access**: whether the TV board URL is behind the passcode or open. It shows nothing secret, but a public URL lets anyone watch. (TV board content)
4. **TV board between Rounds**: what the board shows before the first Round and after Confirm result until the next Start (the last result, or a holding screen). (TV board content, GM round controls)
5. **Announcement lifetime**: how long a Zone closure or other announcement stays in the slot before it clears. (TV board content)
6. **Deathmatch count alive on the board**: the board decision gives a count alive for Battle Royale only; *settled 2026-12-29:* the board shows none in Deathmatch, and the test checklist no longer expects one. (TV board content, test checklist)
7. **Kills credited after the freeze**: this spec has the board show Kills credited by HQ entry or Change puller after the Safe period or during Wrap-up even under the "final" mark; confirm that, or freeze the displayed counts. (Battle Royale additions, TV board content)
8. **Deathmatch tie** at Confirm result: what the board and bot announce when two players share the most Kills. (GM round controls)
9. **Confirm result in the Final arena with more than one survivor**: whether it is refused, or ends with the GM's pick or no winner. (Battle Royale additions, GM round controls)
10. **Controls in states the decisions do not mention**: End Round now while Paused or in the Final arena; Close or Hold Zone while Paused; Returned in Wrap-up; HQ entry in the Final arena for pulls made before the Safe period; Revive of an arena death. The availability table takes a reading for each. (GM round controls, Death registration at HQ)
11. **First write wins beyond deaths**: decided only for recording the same death twice; this spec applies it to every control. (Death registration at HQ)
12. **Hold Zone after its warning is out**: whether the warning is repeated at the new warning Rotation. (GM round controls)
13. **Missed Rotations and the Zone schedule**: when Rotations missed in an outage collapse into one, whether Zone closures and warnings scheduled on the skipped Rotations fire at that one Rotation or are pushed back, and how the Rotation number advances. Likewise a Deathmatch time limit that passes during an outage. (Outage recovery)
14. **Pause during a service outage**: GMs may whistle a freeze while the service is down, but the system can only record a Pause from when a GM presses it, so the time limit is shifted only by the recorded Pause. Whether that is accepted. (Outage recovery)
15. *Settled by [ADR 0003](../../docs/adr/0003-roster-from-namelist-with-registration-photo.md):* HQ can add a Namelist entry by hand (Add entry) for a late sign-up. It is not on the Roster until a Telegram account or a Portal player claims it, so it never needs messages it cannot get. (Roster and onboarding, Join flow)
16. **A removed player who rejoins mid-Round**: whether Kills they made earlier in the same Round are theirs again once they rejoin. (GM round controls)
17. **HQ entry on a waiting late joiner**: whether a Deathmatch late joiner waiting for the next Rotation can be entered as dead, as a Returned player cannot. (Death registration at HQ, GM round controls)
18. **Automated tests**: the decisions set no minimum. Candidates are the Rotation driver (grid, Resume, missed-Rotation collapse, no double Rotation) and the first-write-wins guards. (Rehearsal plan)
19. **Configuration**: environment variable names and whether Secret Manager is used. (Hosting and stack)
20. **Free tier**: the current Cloud Run and Firestore free-tier figures were never checked against an always-on instance and polling pages. (Hosting and stack)

### Namelist and photos

Choices this spec made for the Namelist and registration photo that the user has not confirmed. Each says whether it blocks building. Each ends with the ADR it belongs to.

1. **Consent.** The camp's sign-up consent is assumed to cover taking, storing, showing and sending campers' photos as described in Photos and privacy, including Telegram's own copies, which cannot be deleted, and a photo on a web page (the Portal), where saving cannot be blocked. Blocks registration day, not building. (ADR 0003)
2. **Player identity is the Telegram account** (for a Portal player, the entry: `web-<entryId>`, ADR 0007). On Telegram, Kills and Round state follow the account, not the Namelist entry, so a wrong link fixed mid-Round keeps the Kills with the person who made them, and the existing engine keeps its player IDs. Blocks the data-model change. (ADR 0003)
3. **Ask again is a Remove** that also asks the account for its name: the claim is released at once and the player leaves the ring until they claim again, as a late joiner. For a Portal player it cancels the personal link and sends nothing. The alternative (stay in the ring while re-picking) leaves a player with no entry, or two players with one name. Blocks reworking Ask again. (ADR 0003)
4. **Name search rule**: the typed text starts at the start of any word of the name, ignoring case, accents and punctuation; the whole name of a claimed entry is Already claimed, unless an unclaimed entry is spelled exactly as typed, which is then offered; otherwise only unclaimed entries are offered; up to eight candidates as buttons. Does not block (the rule is one function). (ADR 0003)
5. **No "Is this you?" on the join link**: the desk GM watches the scan, so it claims at once. Does not block. (ADR 0003)
6. **Already claimed is flagged, not resolved**: the refused account's Telegram name and username go on the entry's row until a GM dismisses them; the holder is not told. Does not block. (ADR 0003)
7. **Kill by scan split in two**: the Kill line and the new Target go as two messages, and the Inherited Target line is reordered to "New Target. Your last one is already down.", so a photo is never read as the dead player's. This changes two settled lines. Blocks the Target-photo work only for wording. The user's 2026-12-11 revision kept the old Inherited Target order plus a colon; the spec's reordered line was kept. (ADR 0003)
8. **New join wording**: every line marked "(draft)" in Joining and the Roster, and the Joined and Late joiner messages now carrying the player's own photo. Does not block (wording only). The Join prompt and Ask again were reworded to the revised Handler voice on 2026-12-11. (ADR 0003)
9. **Namelist uniqueness and import**: one `name` column; duplicate names in the sign-ups are skipped and added by hand with a distinguishing name. The real sign-up export's format is not known. Blocks the import, until a sample export is seen. (ADR 0003)
10. **Photo size**: at most 800 pixels on the longest side, JPEG quality 0.8, refused over 700 KB. Big enough for a phone screen and for future altering; small enough for Firestore and a hotspot. Does not block. (ADR 0004)
11. **Registration-day instance**: maximum one instance, allowed to scale to zero until the night. Does not block. (ADR 0004)
12. **Deleting photos after camp**: by hand, within one week of the night, with the whole database (`portalMessages` included). Whether the organisers want a different deadline, and whether Target photo messages should also be deleted from chats within the 48 hours Telegram allows. Does not block. (ADR 0004)
13. **Who may see photos on the panel**: anyone with the one shared passcode. A separate passcode for the desk, or hiding photos outside the desk and HQ, is not specified. Does not block. (ADR 0003)
