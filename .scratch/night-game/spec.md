# Night Game system spec

Status: draft, built from the 17 resolved decisions in [map.md](map.md). Vocabulary is in [GLOSSARY.md](../../GLOSSARY.md); the ring-repair decisions are in [docs/adr/](../../docs/adr/).

How the sections group, and the names cross-references use:

- **Game engine rules**: Domain model, Round lifecycle and the Rotation clock, Ring rules, Deathmatch rules, Battle Royale rules, Pause and outages.
- **Telegram bot**: Join flow, Commands and buttons, Message catalogue, Death by scan, Token and code rules, Known device facts and limits, Telegram platform constraints.
- **Admin panel**, **TV board**, **Architecture**, **Live updates**, **Operations on the night**, **Testing and rehearsal**.
- **Open questions** closes the spec: what the decisions left unsettled, grouped by area. Settle the ones a ticket depends on before building it.

## Overview

The Night Game is a live physical game played at a church youth camp on one night in late December 2026. Every player wears a sash and hunts one assigned player, their Target, while being hunted by another, their Hitman. A Kill is a sash pull on a Hitman's own Target that the system has recorded. The night is played as several Rounds, each in one mode: Deathmatch (dead players respawn, most Kills wins at the time limit) or Battle Royale (dead players become NPCs, last player alive wins).

People:

- **Players**: 30 to 50, each with a phone that has Telegram and a browser. Each joins the Roster once for the whole night.
- **GMs**: 10 to 20 staff who run the game and never play. They are not on the Roster and the system does not know who they are. They staff three HQs and the field.

Three surfaces, all served by one service:

- **Telegram bot**: the only player-facing surface. It enrols players onto the Roster, sends each player their Target on every Rotation, shows a player's QR code when their sash is pulled, receives the Hitman's scan of that code, and sends all timed and broadcast messages. (See Telegram bot.)
- **Admin panel**: a web page behind one shared passcode, used at every HQ and by the GMs running the Round. GMs set up and start Rounds, enter and correct deaths, mark Deathmatch players Returned, Pause, run Battle Royale Zones and the Final arena, and confirm results. (See Admin panel.)
- **TV board**: a web page on a TV showing the Rotation timer, announcements, the top Kills and, in Battle Royale, the count alive and the Zones. It never shows who hunts whom or who is dead. (See TV board.)

Unless stated otherwise, every game rule in this spec is provisional until the camp planning committee agrees the rules. Sections marked "(provisional)" are entirely so; the engine must keep these rules easy to change.

## Out of scope

- Freelancer side-quest clues. They are game context only.
- Jail PvP games. Jail masters run them without the system; the system does not track who is in Jail.
- Night Guard enforcement of Zones and of NPC shouting. The system has no map and no player locations.
- The route a dead player walks after a scan (to HQ, to Jail, or neither). This is a ground rule for the planning committee. The system assumes every dead player reports to HQ and does not enforce it.
- Wrong pulls (a sash pulled that was not the puller's Target). They never reach the system; GMs on the ground handle them.
- Grading players or biasing the ring by skill or Kills. Players who cannot run are handled outside the system.
- Voiding or replaying a Round. Whether a result ending early counts is the GMs' call.
- A scoreboard across the night. Each Round stands alone.
- Tracking which GM did what.

## Domain model

This is the conceptual model. Physical storage is in Architecture.

### Player and Roster

A **player** is a Roster entry: a name and a Telegram link. The **Roster** is the set of players for the whole night.

- A Roster name is unique, compared ignoring case and spaces. (Join and rename rules: see Telegram bot.)
- A person who has tapped Start but not yet typed a name is not on the Roster and does not exist for the engine.
- A player leaves the Roster only by a GM's **Remove**. A removed player who comes back joins again as a new Roster entry.
- A rename changes nothing in the ring and sends no message. The new name appears in the next Target message that carries it.

### Round

A **Round** is one whole game in one mode, with settings fixed at Start:

| Mode | Settings |
| --- | --- |
| Deathmatch | Time limit. |
| Battle Royale | Ordered Zone list, each Zone with the Rotation number it closes on; the living count that triggers the Final arena; the Final arena's name. No time limit. |

The Rotation length is five minutes in both modes and is not a setting. The setup form is prefilled with the settings of the last Round of the same mode.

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
| Wrap-up (Battle Royale, entered because the living count reached one) | a Revive brings the living count back to two or more | Playing, with a fresh Rotation at once |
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

The engine keeps an **assignment history**: every Hitman-to-Target assignment with the Rotation number it belongs to and when it started and ended, including assignments made mid-Rotation by inheritance. HQ entry uses it to list a dead player's recent Hitmen.

### Rotation

A **Rotation** is the global five-minute tick. Rotations are numbered from zero; Rotation zero is the first assignment, at Start. At each tick the whole ring is reshuffled. The clock never shifts because of Kills. How tick times are computed is in Round lifecycle.

### Death and Kill

A **death** record holds: the dead player, the puller (a Roster player, or none), the source (scan, HQ entry, or Final arena), the time it was recorded, and the Rotation number it was recorded in.

- A **Kill** is a death with a puller. A player's Kill count in a Round is the number of the Round's death records crediting them. It is always derived from the death records, so Change puller and Revive correct it.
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
3. Start is refused while a Round is running (Wrap-up included) and when the Roster has fewer than two players.
4. On Start every Roster player is In ring, alive with zero Kills, and Rotation zero fires at once: a random ring is drawn and every player is sent their first Target. There is no scheduled start and no countdown.

### Rotation tick

At each tick, in this order:

1. Waiting players join the ring.
2. Battle Royale events due at this Rotation number are applied (see Battle Royale rules): Safe period start, Zone closures, Zone warnings.
3. If the phase has Targets, the ring is reshuffled (see Ring rules) and every player In ring is sent their new Target, in the same message as any Zone warning or closure. (See Telegram bot.)

### The clock

The clock is computed from stored values, never kept only in memory, so a restarted instance resumes on the same grid. The Round stores:

- `anchorTime` and `anchorIndex`: a time at which Rotation `anchorIndex` fired. Set to the Start time and 0 at Start; moved by Resume and by a Revive that reopens play.
- `lastFiredIndex`: the last Rotation whose tick has been applied.
- Deathmatch `endTime`: Start time plus the time limit, plus the length of every Pause.

```
dueIndex(now)  = anchorIndex + floor((now - anchorTime) / 5 min)
tickTime(k)    = anchorTime + (k - anchorIndex) * 5 min
```

While the phase is Playing or Safe period, the service fires the tick for `dueIndex(now)` whenever it exceeds `lastFiredIndex`. The Rotation timer counts down to `tickTime(lastFiredIndex + 1)`. In Paused, Final arena, Wrap-up and Ended no tick fires.

Deathmatch play stops when `now >= endTime`: the Round enters Wrap-up at once, mid-Rotation if need be. No tick fires at or after `endTime`.

### Missed Rotations

When the service starts and finds a Round in Playing or Safe period with `dueIndex(now) > lastFiredIndex + 1`, the missed Rotations collapse into one tick, fired as Rotation `dueIndex(now)`: one reshuffle, one Target message per player. (How the collapsed tick applies Battle Royale events from the skipped Rotations is an open question.) If a Deathmatch `endTime` passed while the service was down, the Round enters Wrap-up instead. Re-sending Target messages that failed is in Telegram bot.

### Stopping play

Play stops, and the Round enters Wrap-up, when:

- a Deathmatch Round reaches `endTime`;
- a GM presses "end Round now" (one confirm tap), in either mode, in any running phase except Wrap-up;
- a Battle Royale Round's living count reaches one in any phase other than the Final arena. This includes a count reached before a pending Final arena trigger could act: then there is no Safe period and no Final arena.

In the Final arena play does not stop on its own; a GM presses Confirm result.

### Wrap-up

- Nobody has a Target, no tick fires, every scan is refused and no new pull counts.
- HQ entry, Change puller and Revive stay open, for pulls made before play stopped. Remove stays open.
- A player who finishes joining during Wrap-up is Not in this Round and waits for the next Round.
- Every player is told time is up and to report to HQ if their sash was pulled; the TV board shows "Round over, results soon".
- Pause is not offered.
- **Revive that reopens play**: in a Battle Royale Wrap-up entered because the living count reached one, a Revive that brings the living count back to two or more returns the Round to Playing. A fresh Rotation fires at once (numbered and anchored as on Resume), with the revived player In ring.

### Confirm result

One button, one confirm tap, offered in Wrap-up and in the Final arena. It fixes the result, sets the Round to Ended, locks every death and Kill, and announces the result on the bot and the TV board:

- Deathmatch: the top Kills.
- Battle Royale: the winner, the one player still living. A Battle Royale Round that was ended with "end Round now" has no winner.

### Between Rounds

Only the Roster carries over. The next Round starts with everyone In ring, Kills at zero and a fresh ring. Players who joined during the last Round, including its Wrap-up, are on the Roster and play.

## Ring rules (provisional)

### Reshuffle at a Rotation

The whole ring is replaced by a new uniformly random cyclic order of the players In ring. No grade, Kill count or history biases it.

No player keeps the Target they held just before the tick where numbers allow:

- Choose uniformly among cyclic orders in which no player's new Target equals their previous Target. Players who had no Target (just joined, or a ring of one) have no constraint.
- If no such order exists (always the case with two players; possible with three), choose uniformly among the orders with the fewest players keeping their previous Target.

With at most 50 players, drawing random orders until one qualifies, with a fallback after a fixed number of draws, is acceptable.

### Repair at a death

When a player in the ring dies, by any route:

1. The dead player leaves the ring.
2. Their current Hitman inherits their current Target, at once. If the phase has Targets, the Hitman is sent the new Target at once; otherwise no Target is sent and the next tick decides.
3. If the inheriting Hitman would become their own Target (the ring was two), they have no Target.

The ring is repaired as it stands at the moment the death is recorded, whoever pulled and however long ago.

The Kill credit and the repair are separate:

- **Scan**: the scanner gets the Kill. If the scanner is still the dead player's current Hitman, the scanner inherits the dead player's Target. If a Rotation passed since the code was minted, the scanner keeps their own current Target and the dead player's current Hitman inherits.
- **HQ entry**: the puller the GM picks gets the Kill, or nobody does. The dead player's current Hitman inherits, whoever that is.

Worked case: Ana pulls Ben at 4:50. The 5:00 Rotation gives Ben the Hitman Cal and the Target Dee. Ben is entered at HQ at 5:03 with Ana as puller. Ana gets the Kill and nothing else; Cal inherits Dee.

A player's Hitman dying needs no rule of its own: when Hal (Hitman of Xan) is killed, Hal's Hitman inherits Hal's Target, which is Xan, and so becomes Xan's Hitman.

### Scan Kill (engine conditions)

A scan records a Kill only when all of these hold; otherwise it is refused and nothing changes. Code minting, expiry and refusal wording are in Telegram bot.

- The phase is Playing.
- The code is valid: not expired (two minutes from minting), not replaced by a newer code, not already used by a Kill.
- The scanner is the player who was the code owner's Hitman when the code was minted. A Rotation passing in between does not matter.
- The scanner is not dead.
- The code owner is not dead (first write wins, below).
- The scan's tap time (the Telegram message date) is at most 30 seconds before it reaches the bot.

A scan of an NPC, of the scanner's own code, or by anyone other than the mint-time Hitman is refused as not their Target.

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

On any death of the running Round (scanned, entered or arena; current or past), a GM moves the Kill to another Roster player or removes it ("no Kill"). The ring is not touched. The old and new puller are both told. Allowed until Confirm result.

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

- Takes a player off the Roster at once, in any state (In ring, Waiting, Dead, NPC, Not in this Round). One confirm tap. The player is told how to come back.
- If they were In ring, the ring is repaired as at a death: their Hitman inherits their Target. No Kill is credited and no death is recorded.
- Kills they already made stay counted for that Round; existing death records are unchanged.
- In Battle Royale a Remove of a living player lowers the living count like a death, both for the Final arena count trigger and for the count reaching one.
- To come back, the person sends Start and types a name again, and is then a late joiner. There is no restore and no "sit out this Round" control.

### Thin ring in Deathmatch

No special rule. The ring may drop to two (the pair hunt each other), one (no Target) or none, and the Round runs on to its time limit; Waiting players join at the next Rotation.

## Deathmatch rules (provisional)

- **Setup**: a time limit. Rotation length fixed at five minutes.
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

The count and button triggers act like this: the pending trigger is set at once; Kills carry on as normal until the next tick; at that tick the Safe period starts; at the tick after, the Final arena starts. The button can be undone until the Safe period starts. If the living count reaches one before the Safe period starts, the Round enters Wrap-up and there is no Safe period or Final arena.

When the Safe period starts, every Zone still open is closed without its own warning or closure announcements. One announcement, to everyone including NPCs, says every Zone is closed, no Kills, and names the Final arena to move to.

### Safe period

- Exactly one Rotation. Nobody has a Target, no new pull counts and every scan is refused.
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

### Two kinds of failure

Players reach Telegram on their own mobile data; venue Wi-Fi carries only the HQ laptops and the TV.

- **Venue link down, service up**: the field plays on and there is no Pause. HQ moves to a phone hotspot, or logs deaths on paper until it is back. (TV board behaviour: see TV board.)
- **Service down**: everyone is blind. Short outages (under one Rotation) are played through; for longer ones GMs whistle a Pause on the ground.

### Pause

- Always a GM's decision on the admin panel, never automatic.
- Offered in Playing and in the Safe period. Not offered in the Final arena or Wrap-up, where the clock is already stopped.
- While Paused: the clock is halted, nobody has a Target, no new pull counts, every scan is refused and no code can be shown. HQ entry, Change puller, Revive, Returned and Remove stay open, for pulls made before the whistle. Players can still join.
- With the service up, a Pause sends every player a message and turns the TV board to "PAUSED" with the timer stopped. With the service down, the whistle is the only signal.

### Resume

At Resume time `R`, for a Pause that began at `S` during Rotation `n`:

- Deathmatch `endTime` moves later by `R - S`.
- **Paused from Playing**: Rotation `n + 1` fires at once as a fresh Rotation: `anchorTime = R`, `anchorIndex = n + 1`. Everything scheduled for Rotation `n + 1` happens at that tick (Waiting players join, Zone events, a pending Final arena trigger starts the Safe period). Because Zone closures are keyed to Rotation numbers, they shift with the grid.
- **Paused from a Safe period**: the Safe period restarts as a full Rotation: `anchorTime = R`, `anchorIndex = n`, no reshuffle. The Final arena starts at the tick after.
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


The bot is how players join the Roster, receive their Targets and every timed message, and show the code a Hitman scans to record a Kill. It is part of the one service (see Architecture). The bot carries out the outcomes of the Game engine rules; it does not decide them. Where this spec says "the ring is repaired" or "the Kill is credited", the rule itself is in Game engine rules.

**Provisional.** Every game rule in this spec is provisional until the camp planning committee agrees. The deep-link mechanism, the device facts in "Known device facts and limits" and the Telegram facts in "Telegram platform constraints" are technical findings, not committee rules.

**Wording.** Message text quoted in this spec is the settled draft and is to be carried as written. Names, counts, Zones, the arena and the time limit in quoted text are stand-ins to be filled from live data: `Ana L` is the recipient or code owner, `Ben K` the dead or scanned player, `Dee M` a Target, `Cal W` a winner, `Field`/`Hall`/`Courtyard` Zones, `Basketball Court` the Final arena, `45 minutes` the time limit.

## Join flow (provisional)

### Getting to the bot

- A player joins by scanning a QR code that opens the bot (a plain link to the bot; no payload is needed), then tapping Start. No web join page, no room code, no proof of identity, no roster import.
- Tapping Start is what lets the bot message the player; a bot cannot message anyone who has not started it.
- A player joins once and stays on the Roster for every Round of the night. The Roster holds a name and the Telegram account link only. There is no photo.

### Name prompt

1. On `/start` with no payload from a Telegram account that is not on the Roster, the bot sends the join prompt and waits for a name.
2. The player types a name. The bot checks it against the Roster (below).
3. If the name is accepted, the player is on the Roster from that moment, and the bot sends the joined confirmation, which shows the player's Roster name and carries the Show my code button.
4. A player who has tapped Start but not typed an accepted name is not on the Roster, is not shown on the admin panel, and is not in any Round.

The confirmation the player gets depends on the Round state at the moment the name is accepted:

| State when the name is accepted | Message | What happens next |
| --- | --- | --- |
| No Round running (before the first Round, or after Confirm result) | Joined | In the next Round from its start |
| Deathmatch Round in play or paused | Late joiner, Deathmatch | Enters the ring at the next Rotation |
| Battle Royale Round in any phase | Late joiner, Battle Royale or Wrap-up | In from the next Round |
| Any Round in Wrap-up | Late joiner, Battle Royale or Wrap-up | In from the next Round |

### Uniqueness and refusals

- A Roster name is unique. A typed name is refused if it matches a name already on the Roster **ignoring case and spaces**: compare after removing all whitespace and folding case, so `sarah t`, `Sarah T` and `SarahT` all match `Sarah T`. The player's own current name does not count against them (relevant to "Ask again").
- On a refusal the bot sends "Name already taken", naming the existing name, and waits for another name. The player who already holds the name keeps it untouched and is not told.
- Near-matches (`Josh` and `Joshua`, `Sarah T` and `Sarah Tan`) are accepted without comment. Spotting them is the GM's advised Roster check before a Round (see Admin panel).
- The same uniqueness rule applies to every way a name is set: the first join, a retype after "Ask again", and a GM's rename on the admin panel (the panel refuses; the bot is not involved).

### Ask again

- A GM can press "Ask again" on a Roster row. The bot sends that player the Ask again message and waits for a name, which goes through the same uniqueness check.
- "Ask again" and a GM rename both work while a Round is running.
- A rename (by hand or by a retype after "Ask again") messages nobody else. The Hitman hunting that player keeps the old name until their next Target message, at most one Rotation. Every Target message sent after the rename uses the new name.

### Removed players and coming back

- When a GM presses Remove, the player is off the Roster at once, in any state. The bot sends them "Removed from the Roster". If they were in the ring, their Hitman is sent their Target at once (see the message catalogue).
- A removed player comes back by sending `/start` and typing their name again. They are then a new join, handled as a late joiner by the table above. There is no restore and no "sit out this Round".

### Before and between Rounds

- After joining and before the first Round, the player has the Joined message and its Show my code button. Tapping it gets "Show my code refused: no Round", which repeats their Roster name.
- Between Rounds (after the result message and before the next Round start) the player gets nothing new; Show my code gives the same "no Round" refusal.
- Every Round starts with everyone on the Roster alive with zero Kills. Each player's Round starts with the Round start message carrying their first Target.

## Commands and buttons

### Player states

The bot's behaviour depends on the player's state:

| State | Meaning |
| --- | --- |
| Not joined | Has never started the bot, or has started it but has no accepted name, or was removed |
| Awaiting name | Bot has sent the join prompt or the Ask again message and expects a typed name. A player asked again is still on the Roster under their old name meanwhile |
| On the Roster, no Round | Joined; no Round running |
| Alive, in the ring | Has a current Target |
| Alive, waiting | On the Roster during a Round but not in the ring yet: a Deathmatch late joiner, a Deathmatch player marked Returned, or a revived player. Joins the ring at the next Rotation |
| Waiting for next Round | Joined during a Battle Royale Round or a Wrap-up |
| Dead (Deathmatch) | Recorded dead; in Jail or walking to HQ until a GM taps Returned |
| NPC (Battle Royale) | Recorded dead for the rest of the Round |
| No Kill phase | Any player while the Round is in a Pause, Safe period, Final arena or Wrap-up |

### What the bot offers

The player-facing interface is small: `/start`, the Show my code button, and a command that does the same as the button.

| Input | Not joined | Awaiting name | On the Roster, no Round | Alive, in the ring | Alive, waiting / waiting for next Round | Dead or NPC | No Kill phase |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/start` (no payload) | Join prompt | Not decided | Not decided | Not decided | Not decided | Not decided | Not decided |
| `/start <token>` (a scanned code) | Scan handling (Death by scan) | Scan handling | Scan handling | Scan handling | Scan handling | Scan handling | Scan handling |
| Typed text | Not decided | Taken as the name | Not decided | Not decided | Not decided | Not decided | Not decided |
| Show my code (button or command) | Not offered | Not offered | Refused: no Round | Mints and sends a code | Not decided | Refused: already dead | Refused: Pause, Safe period, Wrap-up |

- **Show my code** is an inline button under the Joined message and under the "Code expired or used" message to a code's owner. The join must end by telling the player they can call up their code with a bot command, so a command doing the same must exist (its name is not decided; the prototypes used `/code`).
- There is no player command to see the current Target again, no self-report of a death, and no in-chat scanner. The Mini App scanner is not built (see Known device facts and limits).
- The "Not decided" cells are listed under Open questions.

## Message catalogue (provisional)

### Voice rules

1. **Handler voice.** The bot speaks as the player's contact at the agency: short, dry, second person. Plain voice is rejected. New lines not quoted below are to be written in the Handler voice.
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
   | 🏆 | Result |

3. **A Target's name is never on the first line.** Every message carrying a Target leads with a neutral line and puts the name last, alone on its line (or after "Your Target:" at Round start), so a lock-screen notification preview does not show it. Whether previews show later lines is a rehearsal check (see Testing and rehearsal). If the name leaks, the fallback is Telegram's spoiler formatting on the name.
4. **A death never names the killer.** There is one death message per mode, identical for a scan, an HQ entry with a puller and an HQ entry with no Kill.
5. **Every Kill message carries the running count**: the recipient's Kills in the current Round after the change ("That's 3", "You're back to 2").
6. **A Target is a name only**: no photo, group, cabin or description.
7. **A rename messages nobody.**
8. **Every refusal says why and what to do next**, on both phones for a scan refusal.
9. The bot never says who hunts whom beyond telling a Hitman their own Target, and never tells anyone the name of the player hunting them.

### Delivery rules

- "Everyone" means every player on the Roster at the time, in any state, including dead players and NPCs. "Every living player" means every player in the ring.
- An NPC gets one death message, then only broadcasts: Zone warnings and closures, Safe period, Final arena, Pause, Resume, Wrap-up, result. Never a Target.
- Nobody is sent a Target during a Pause, Safe period, Final arena or Wrap-up. An event that would hand someone a Target in those phases (an HQ entry, a Remove) changes the ring but sends no Target message; the player gets their Target at the next Rotation that assigns Targets.
- A Rotation message is one message per player: any Zone lines first, then the Target block.
- After a restart of the service or a failed send, the bot re-sends the current Target to every player who has not yet been sent this Rotation's Target, and drops any older unsent Target messages. The service must therefore record, per player, which Rotation's Target was last delivered.
- A Rotation missed while the service was down collapses into one reshuffle on boot; players get one Target message for it, not one per missed Rotation.

### Joining and the Roster

| Message | Trigger | Recipient | Must contain | Must never contain | Wording |
| --- | --- | --- | --- | --- | --- |
| Join prompt | `/start` with no payload from someone not on the Roster | That person | Ask for the name people at camp use: first name plus surname initial, with an example | | `🕶 The agency has been expecting you.`<br>`What do they call you around camp? First name and surname initial, like "Sarah T".` |
| Name already taken | Typed name matches a Roster name | That person | The existing name; ask for the name again with a surname | Anything about the player who holds the name beyond the name | `🕶 We already have a Sarah T on file. Give me your name again, with your full surname.` |
| Joined | Name accepted, no Round running | The player | Their Roster name; wait for the Round; Show my code explained; [Show my code] button | | `🕶 You're on the books, Ana L.`<br>`Sit tight until the Round starts. If someone pulls your sash, tap Show my code and let them scan it. Die with dignity.`<br>`[Show my code]` |
| Late joiner, Deathmatch | Name accepted during a Deathmatch Round in play or paused | The player | Roster name; first Target at the next Rotation | | `🕶 You're on the books, Ana L. A Round is already running. Your first Target arrives at the next Rotation.` |
| Late joiner, Battle Royale or Wrap-up | Name accepted during a Battle Royale Round or any Wrap-up | The player | Roster name; in from the next Round | | `🕶 You're on the books, Ana L, but this Round is closed to new arrivals. You're in from the next one.` |
| Ask again | GM presses "Ask again" | The player | Ask for the name again, first name and surname initial | | `🕶 HQ can't read your file. Give me your name again: first name and surname initial.` |
| Name accepted after Ask again | Retyped name accepted | The player | The new Roster name | | To write in the Handler voice |
| Removed from the Roster | GM presses Remove | The removed player | That HQ removed them; how to come back: send /start and type the name again | Any Kill or death language | `🕶 HQ has pulled your file. If that's a mistake, send /start and give me your name again.` |
| Rename | GM renames, or a retype after Ask again | Nobody else | | | No message |

### Round start and Targets

| Message | Trigger | Recipient | Must contain | Must never contain | Wording |
| --- | --- | --- | --- | --- | --- |
| Round start, Deathmatch | GM starts a Deathmatch Round (Rotation zero) | Everyone, each with their own first Target | Mode; time limit; most Kills wins; new Target every 5 minutes; the Target name last | Target name on line 1 | `🎯 Deathmatch is live. 45 minutes, most Kills wins. Expect a new Target every 5 minutes.`<br>`Your Target: Ben K` |
| Round start, Battle Royale | GM starts a Battle Royale Round (Rotation zero) | Everyone, each with their own first Target | Mode; one life, last standing wins; new Target every 5 minutes; Zones will close; Target name last | Target name on line 1 | `🎯 Battle Royale is live. One life, last one standing wins. New Target every 5 minutes. Zones will close, so watch for my warnings.`<br>`Your Target: Ben K` |
| Target on a Rotation | Every Rotation tick that assigns Targets, including the first Rotation after a late join, a Returned tap or a Revive | Every living player | Neutral first line; Target name last | Target name on line 1 | `🎯 New Target`<br>`Dee M` |
| Kill by scan, with inherited Target | Accepted scan where the scanner is the dead player's current Hitman | The scanner | Dead player's name; running count; the inherited Target, name last | The Target name on line 1 | `✅ Ben K is down. That's 3.`<br>`🎯 New Target`<br>`Dee M` |
| Kill by scan, no inherited Target | Accepted scan where a Rotation has passed since the code was minted and the scanner is no longer the dead player's current Hitman | The scanner | Dead player's name; running count. The scanner keeps their current Target | A new Target | The first line of the message above: `✅ Ben K is down. That's 3.` |
| Inherited Target | The ring is repaired outside a scan by the scanner: an HQ entry, a scan by the code's mint-time Hitman after a Rotation, or a Remove. Sent at once, and only in a phase where Targets are held | The dead (or removed) player's current Hitman, who may not be the puller | Neutral first line that the last Target is gone; new Target name last | The puller's name; Target name on line 1 | `🎯 Your last Target is already down. New Target`<br>`Dee M` |
| Kill recorded at HQ | HQ entry with a puller | The credited puller, alive or dead | Dead player's name; running count | | `✅ HQ confirms it: Ben K is down. That's 3.` |

### Codes, deaths and corrections

| Message | Trigger | Recipient | Must contain | Must never contain | Wording |
| --- | --- | --- | --- | --- | --- |
| Show my code | Player taps Show my code (or the command) and a code may be minted | The player | The QR image (see Death by scan) with a caption: their own Roster name; hold it up for the Hitman's camera; lifetime 2 minutes | | Caption: `💀 Ana L`<br>`Hold this up for your Hitman's camera. It burns in 2 minutes.` |
| Death, Deathmatch | Death recorded in a Deathmatch Round by scan or HQ entry | The dead player | They are down; report to HQ now; hands off sashes until back | The killer's name; how the death was recorded | `💀 You're down.`<br>`Report to HQ now. Hands off every sash until you're back.` |
| Death, Battle Royale (NPC) | Death recorded in a Battle Royale Round by scan, HQ entry, or a GM tapping an arena death | The dead player | They are down; report to HQ; NPC for the rest of the Round: sash stays on, cannot kill or be killed | The killer's name; how the death was recorded | `💀 You're down.`<br>`Report to HQ. You're an NPC for the rest of this Round: sash stays on, and you can't kill or be killed.` |
| Returned from Jail | GM taps Returned on a dead Deathmatch player | That player | Back in play; stay at HQ; Target at the next Rotation | | `🕶 You're back on the books. Stay at HQ. Your Target arrives at the next Rotation.` |
| Revive | GM revives a dead player | That player | The death is struck; alive; Target at the next Rotation | Who recorded the death or who pulled | `🕶 HQ has struck your death from the record. You're alive. Target arrives at the next Rotation.` |
| Change puller, Kill taken away | GM moves the credit away from a puller (to someone else or to "no Kill") | The old puller | Dead player's name; not their Kill; new running count | The new puller's name | `✅ Correction from HQ: Ben K was not your Kill. You're back to 2.` |
| Change puller, Kill given | GM moves the credit to a puller | The new puller | Dead player's name; their Kill; new running count | The old puller's name | `✅ Correction from HQ: Ben K was yours after all. That's 3.` |

Change puller never moves the ring, so it never sends a Target. The dead player is not messaged on a Change puller.

### Scan refusals

Each refusal sends one line to the Hitman (the scanner) and one to the code's owner. If the scanner is the owner (their own code), both lines go to that one chat. When the token is unknown there is no owner to tell (see Death by scan).

| Refusal | To the Hitman | To the code's owner |
| --- | --- | --- |
| Not your Target (also an NPC's code, your own code, a code whose owner is no longer alive in the Round) | `❌ No Kill. Ben K is not your Target. Leave them be.` | `❌ That scan didn't count. You're still alive. Move.` |
| Code expired or already used | `❌ That code is dead. Have them show a fresh one.` | `❌ Your code burned out. Tap Show my code again.`<br>`[Show my code]` |
| Safe period, Pause or Wrap-up | `❌ No Kill. Nobody is fair game right now.` | `❌ That scan didn't count. If your sash was pulled before the stop, report to HQ.` |
| Scan arrived late | `❌ That scan reached me too late. Take Ben K to HQ to make it count.` | `❌ A scan of your code came in too late. If your sash was pulled, report to HQ.` |
| You are dead | `❌ No Kill. You're down yourself. If you pulled first, take it up with HQ.` | `❌ That scan didn't count. If your sash was pulled, report to HQ.` |

Must never contain, for all refusals: the name of the owner's Hitman to the owner, or any Target of the scanner other than the scanned player.

### Show my code refusals

| Refusal | Trigger | Wording |
| --- | --- | --- |
| Already dead | Dead Deathmatch player or NPC taps Show my code | `💀 You're already down. Nothing to show.` |
| No Round | No Round running | `🕶 No Round is running. You're on the books as Ana L.` |
| Pause, Safe period, Wrap-up | Round in one of these phases | `🕶 Nobody is fair game right now. If your sash was pulled before the stop, report to HQ.` |

### Battle Royale broadcasts

| Message | Trigger | Recipient | Must contain | Must never contain | Wording |
| --- | --- | --- | --- | --- | --- |
| Zone warning | The Rotation before a Zone's closure | Everyone. Living players get it in their Rotation message above the Target block; NPCs get the warning line only | Zone name; closes in 5 minutes; get out | Target name on line 1 | `⚠️ Field closes in 5 minutes. Get out now.`<br>`🎯 New Target`<br>`Dee M` |
| Zone closure | The Rotation a Zone closes on | Everyone, as above | Zone name closed; the Zones still open | Target name on line 1 | `⛔ Field is closed. Still open: Hall, Courtyard.`<br>`🎯 New Target`<br>`Dee M` |
| Safe period | The Rotation the Safe period starts (by schedule, count trigger or GM button) | Everyone, NPCs too | Ceasefire; no Kills for 5 minutes; every Zone is closed; the Final arena name; go there | A Target | `⚠️ Ceasefire. No Kills for 5 minutes. Every Zone is closed. Get to the Basketball Court: the Final arena is next.` |
| Final arena | The Rotation after the Safe period | Everyone, NPCs too | Arena live; no more Targets; every survivor fair game; the arena GM has the last word | A Target | `⚠️ Final arena is live. No more Targets. Every survivor is fair game. The GM at the Basketball Court has the last word.` |

Zone closures happen only on a Rotation tick. A GM closing a Zone early or holding it changes which tick carries the warning and the closure (see Game engine rules); the bot only sends what each tick carries. When the Final arena comes early, the remaining closures are skipped and the Safe period message is the one announcement that all Zones are closed.

### Stops and endings

| Message | Trigger | Recipient | Must contain | Must never contain | Wording |
| --- | --- | --- | --- | --- | --- |
| Pause | GM presses Pause (service up) | Everyone | Paused; hold position; nobody fair game; pulled before now, report to HQ | A Target | `⏸ PAUSED. Hold where you are. Nobody is fair game. If your sash was pulled before now, report to HQ.` |
| Resume | GM presses Resume (a fresh Rotation starts) | Everyone; living players get a fresh Target | Back on; fresh Target name last | Target name on line 1 | `▶️ Back on.`<br>`🎯 New Target`<br>`Dee M` |
| Wrap-up | Play stops: Deathmatch time limit, "end Round now", or a Battle Royale ring down to one outside the Final arena | Everyone | Time; stand down; pulled and never scanned, report to HQ now; results soon | A Target; a winner | `⏹ Time. Stand down. If your sash was pulled and never scanned, report to HQ now. Results soon.` |
| Result, Deathmatch | GM presses Confirm result | Everyone | Round over; ranked players with Kills; the recipient's own count | | `🏆 Round over.`<br>`1. Cal W, 7`<br>`2. Ana L, 5`<br>`3. Dee M, 4`<br>`Your count: 5.` |
| Result, Battle Royale | GM presses Confirm result with a winner | Everyone | Round over; the winner's name | | `🏆 Round over. Last one standing: Cal W.` |
| Result, Battle Royale ended early | GM presses Confirm result after "end Round now" | Everyone | Round over; called early; no winner | A winner | `⏹ Round over. Called early, no winner.` |

A Deathmatch Round ended early uses the same Deathmatch result, ranked by recorded Kills. After Confirm result the Round is locked and the bot sends nothing more about it. During a service outage the bot sends nothing; the whistle on the ground is the only signal.

## Death by scan (provisional)

### Overview

The Hitman pulls the Target's sash. The Target taps Show my code; the bot sends a QR code. The Hitman scans it with the phone's own camera; Telegram opens the bot chat; the Hitman taps Start; the bot receives `/start <token>` from the Hitman's account. The service checks the scan, and on success records the Kill, repairs the ring and messages both phones. Showing the code is the dead player's consent: a scan with no pull needs the owner's cooperation. Two colluding players can fake a Kill; this is accepted.

### Step 1: minting the code (Target's phone)

1. The player taps Show my code (button or command).
2. The service refuses to mint, with a Show my code refusal, if the code could never be scanned: the player is dead or an NPC, no Round is running, or the Round is in a Pause, Safe period or Wrap-up.
3. Otherwise it mints a token and stores a code record:
   - `token`: 16 random bytes encoded base64url, 22 characters, opaque. It carries no player ID and no signature; it is looked up in the datastore.
   - `owner`: the player who tapped.
   - `hitman`: the owner's current Hitman at this moment (the **mint-time Hitman**).
   - `round`: the current Round.
   - `mintedAt`: when the service handled the tap.
   - `state`: live.
4. Any earlier live code of the same owner is cancelled (state: cancelled). Only one live code per owner exists.
5. The service renders a PNG QR code of the deep link and sends it with `sendPhoto`, `protect_content` on, and the Show my code caption.

### Step 2: the deep link

- Format: `https://t.me/<bot_username>?start=<token>`.
- The whole link is under 80 characters (`https://t.me/` plus a bot username of at most 32 characters plus `?start=` plus 22). Research advice: a short bot username and medium error correction keep the QR easy to read off a dim screen.
- The Bot API cannot make a QR image. The service generates the PNG in memory and uploads it; no storage bucket or public URL is involved.

### Step 3: scanning (Hitman's phone)

1. The Hitman opens the phone camera and points it at the code on the Target's screen.
2. The camera shows the link; the Hitman taps it. The phone opens the Telegram app at the bot chat.
3. Telegram replaces the input bar with a Start button, even though the Hitman has already started the bot. The Hitman taps Start.
4. Telegram sends the message `/start <token>` from the Hitman's account. The message's `from` identifies the scanner; its `date` field is the time of the tap on Start.

Nothing is recorded until Start is tapped. A Hitman who scans and walks off has recorded nothing. The `/start <token>` message stays visible in the Hitman's chat; this is harmless because a token records at most one Kill.

### Step 4: the checks, in order

On every `/start` with a payload, the service checks in this order and stops at the first refusal. Every refusal records nothing and leaves the code as it was.

```
on "/start <payload>" from scanner, with message date tapAt, received at now:
  code = lookup(payload)
  1. if code is null (never minted, or garbage):
       tell scanner "Code expired or used" (Hitman line); stop       # no owner to tell
  2. if now - tapAt > 30 seconds:
       refuse "Scan arrived late"; stop
  3. if code.state is used or cancelled, or tapAt > code.mintedAt + 2 minutes,
     or code.round is not the current Round:
       refuse "Code expired or used"; stop
  4. if the current Round is not in play (no Round, Pause, Safe period,
     Final arena, Wrap-up, or ended):
       refuse "Safe period, Pause or Wrap-up"; stop
  5. if scanner is not code.hitman, or scanner is code.owner,
     or code.owner is no longer alive in this Round (dead, NPC, removed):
       refuse "Not your Target"; stop
  6. if scanner is dead (or an NPC) in this Round:
       refuse "You are dead"; stop
  7. accept: record the Kill (step 5)
```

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
| Scanner is the dead player's current Hitman (the usual case) | Kill by scan, with inherited Target | Death message for the mode | (is the scanner) |
| A Rotation passed since mint; scanner is the mint-time Hitman but not the current one | Kill by scan, no inherited Target; keeps their current Target | Death message for the mode | Inherited Target |

A scanned death is complete. It needs no HQ confirmation and nothing is pending if the dead player never reaches HQ. The dead player is still expected to report to HQ; the Hitman does not wait on it.

### Same death twice

A death can arrive by scan and by HQ entry, or by two HQ desks. The first write wins. A later scan of a player already recorded dead fails check 5 and gets "Not your Target". A later HQ entry is refused on the admin panel (see Admin panel). The write of a scan must be atomic against an HQ entry of the same player, so one death and at most one Kill are recorded.

### When a scan cannot happen

The dead player walks to HQ and a GM makes an HQ entry (see Admin panel). This covers a dead phone, any refused scan after a real pull, a code minted after a Rotation for a pull made before it, a late scan, a pull by a Hitman who has since died, and pulls during a service outage (logged on paper at HQ). An HQ entry sends the same messages as a scan: death message to the dead player, Kill recorded at HQ to the credited puller if any, Inherited Target to the dead player's current Hitman.

## Token and code rules (provisional)

### Lifetime

- A code lives **2 minutes** from the moment the service handles the tap on Show my code (`mintedAt`).
- A scan counts as within the lifetime if its tap time (`date` field) is at or before `mintedAt + 2 minutes`.
- A fresh tap on Show my code cancels the owner's previous code at once, whether or not it had expired.
- A code belongs to the Round it was minted in; it is never good in another Round.

### Who it is good for

- Only the **mint-time Hitman**: the owner's Hitman at the moment of minting. Nobody else can redeem it: not a bystander, not the owner, not the player who became the owner's Hitman at a later Rotation.
- This holds across a Rotation: if a Rotation passes between mint and scan, the mint-time Hitman can still redeem the code within its 2 minutes. The Kill is theirs and the ring is repaired as it stands at the scan: the owner's current Hitman inherits the owner's current Target, and the scanner keeps their own current Target.
- A code minted **after** a Rotation, for a pull made before it, names the new Hitman. The puller's scan is refused as "Not your Target" and the death goes to HQ entry, where a GM can credit an earlier Hitman.

### What uses it up

- **Only a recorded Kill.** Every refused scan (bystander, wrong Hitman, own code, late, wrong phase, dead scanner) leaves the code live until it expires or is cancelled.
- Replays are therefore harmless: after a Kill the code is used, and any later Start on it gets "Code expired or used". In the device test, three Start taps on one code during an outage produced one acceptance and two refusals as used.

### The 30-second scan-age rule

- A scan is refused as late if `receivedAt − message.date > 30 seconds`, where `message.date` is the Unix-seconds `date` field of the `/start <token>` message and `receivedAt` is the service's clock when the update is handled.
- The `date` field is the time of the tap on Start, not of delivery (shown by the device test). Telegram re-delivers updates queued during a service outage, possibly hours later and in no documented order. The paper log at HQ is the record for that time, and a late scan must not collide with the same death entered from paper.
- A normal scan in the dark took about 5 seconds from the code being sent, well inside the window.

### Show my code refusals

The service refuses to mint a code that could never be scanned:

| Player or Round state | Refusal |
| --- | --- |
| Player is dead (Deathmatch) or an NPC | Already dead |
| No Round running | No Round |
| Round in a Pause, Safe period or Wrap-up | Pause, Safe period, Wrap-up |

### Refusal table, both phones

| Refusal | Condition | Hitman is told | Owner is told |
| --- | --- | --- | --- |
| Not your Target | Scanner is not the mint-time Hitman; or is the owner; or the owner is already dead, an NPC or removed | No Kill; the scanned player is not your Target | The scan did not count; you are still alive |
| Code expired or already used | Unknown token, cancelled, used, past 2 minutes, or from another Round | The code is dead; ask for a fresh one | Tap Show my code again (with the button) |
| Safe period, Pause or Wrap-up | The Round is not in play | No Kills now | If your sash was pulled before the stop, report to HQ |
| Scan arrived late | Tap more than 30 s before receipt | Go to HQ to make it count | If your sash was pulled, report to HQ |
| You are dead | Scanner is dead or an NPC | You are dead; a pull before your death goes to HQ | If your sash was pulled, report to HQ |

The exact lines are in the message catalogue.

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
- If Telegram is not installed on the scanning phone, the link opens the `t.me` web page with a button to open Telegram (from Telegram's docs; not tested). Every player is assumed to have Telegram.

### Fallback if the Android camera scan fails

Build the Mini App scanner, and only then:

- It uses `Telegram.WebApp.showScanQrPopup` (Bot API 6.4 or later), which opens a native scanner inside Telegram and returns the raw text of the scanned code.
- It reads the same deep-link codes; the service takes the token from the scanned URL and runs the same checks. Codes, tokens and rules do not change.
- It needs one HTTPS page served by the same service, opened from the bot. Either an inline `web_app` button (the page posts `initData` and the scanned text to the service, which must validate `initData` by HMAC-SHA-256 keyed from the bot token and check `auth_date`), or a reply-keyboard `web_app` button whose page calls `sendData` (up to 4096 bytes, arrives as a `web_app_data` message from the Hitman's account; no `initData` check; costs a permanent keyboard button in every chat).
- The page should check `isVersionAtLeast('6.4')` and tell the player to scan with the camera if it fails.
- The scan time for the 30-second rule on this path is not established by any test (see Open questions).

## Telegram platform constraints

Only constraints stated by the research or tests are listed here.

- **Deep-link payload**: up to 64 characters, only `A-Z a-z 0-9 _ -`. The 22-character base64url token fits.
- **Start delivers the payload to an already-started bot**, but only after the user taps Start; nothing is sent on scan alone.
- **A bot cannot message a user who has not started it.** Every Roster player has started it, because joining begins with Start.
- **The `/start <token>` message carries the sender's user ID**, which identifies the scanner. No other proof of identity is used.
- **`date` field**: Unix seconds, the time of the user's tap. One-second resolution; the 30-second rule must use the service's own clock for receipt.
- **Queued updates**: when the service is down, Telegram keeps undelivered updates up to 24 hours and re-delivers them with no documented order, count or pace. Every handler must be safe to receive old updates; the 30-second rule covers scans.
- **`sendPhoto`**: up to 10 MB for an uploaded file, width plus height at most 10000, aspect ratio at most 20; caption 0 to 1024 characters. `protect_content` protects against forwarding and saving; the docs do not mention screenshots.
- **`deleteMessage`**: a bot can delete its own messages in a private chat within 48 hours of sending.
- **No QR method** in the Bot API.
- **One bot token, one receiver**: webhook on Cloud Run, long polling on localhost. Running the bot locally takes it away from the deployed service until the webhook is registered again (see Architecture).
- **Bursts**: a Rotation sends one message to every living player at once (up to about 50). The rehearsal expects a burst of 50 messages to arrive within a few seconds. Telegram's sending rate limits are not covered by the research (see Open questions).

## Admin panel (provisional)

The admin panel is the only GM surface. GMs never use Telegram to run the game. Every rule in this section is provisional until the planning committee agrees, except access, which is a technical choice.

### Access

- One web page served by the service (see Architecture), behind one shared passcode. There are no per-GM logins, no GM accounts and no record of which GM made a change.
- GMs are not on the Roster and the system does not know who they are.
- Controls that need a confirm (listed per control below) ask for one confirm tap. No control asks for the passcode a second time.
- The panel is used on HQ laptops at three HQs and on a phone at the Final arena. All of them see the same screen; there is no per-HQ view.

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
2. **HQ desk**: a name search at the top, the Roster below it with each player's state and the action that fits, and this Round's death list.
3. **Round setup**: shown in place of the Round controls when the state is No Round.
4. **Zones** (Battle Royale only): the Zone schedule with its controls.
5. **Last result**: the confirmed result of the previous Round, viewable between Rounds.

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
| Undo Start Final arena (BR) | | Yes, until the Safe period starts | | | | | No |
| HQ entry | | Yes | Yes | Yes | | Yes | No |
| Arena death (BR) | | | | | Yes | | No |
| Change puller | | Yes | Yes | Yes | Yes | Yes | No |
| Revive | | Yes | Yes | Yes | Yes | Yes | No |
| Returned (DM) | | Yes | Yes | | | | No |
| Undo Returned (DM) | | Yes, until the next Rotation | Yes | | | | No |
| Confirm result | | | | | Yes | Yes | Yes |
| Rename, Ask again | Yes | Yes | Yes | Yes | Yes | Yes | No |
| Remove | Yes | Yes | Yes | Yes | Yes | Yes | Yes |

Cells for which the decisions are silent (End Round now while Paused or in the Final arena, Zone controls while Paused, Returned in Wrap-up, HQ entry in the Final arena) are listed in Open questions; the table shows the reading this spec takes.

### Roster management

The Roster is every player who has finished joining (see Join flow). A player who has tapped Start but not typed a name is not on the Roster and does not appear on the panel. There is no hand-add of a player and no Roster import.

Each Roster row shows the player's name and, while a Round is running, their state in it.

- **Rename** (any time, including mid-Round): the GM types a new name. Refused if it matches another Roster name exactly, ignoring case and spaces; the refusal says which player holds it. On success nobody is messaged. The new name appears from the player's Hitman's next Target message, so a Hitman may hold the old name for up to one Rotation.
- **Ask again** (any time): the bot re-asks that player for their name (see Join flow). The same uniqueness rule applies to the retyped name. Nobody else is messaged.
- **Remove** (any time, any player state; confirm tap): takes the player off the Roster at once. If they are in the ring, the ring is repaired as at a death (their Hitman inherits their Target; see Game engine rules). No Kill is credited and nothing is added to the death list. Kills they already made stay for that Round. In Battle Royale a Remove lowers the living count like a death, for the Final arena trigger and for the ring down to one. The removed player is told, with how to come back (see Message catalogue). There is no restore button: a removed player comes back by joining again in the bot, and is then a late joiner.
- **Roster check** (advised, not enforced): before a Round a GM looks over the Roster for bad or near-duplicate names ("Josh" and "Joshua", "Sarah T" and "Sarah Tan") and fixes them with Rename or Ask again. Nothing stops a Round starting unchecked.

### Round setup

Shown when the state is No Round. The form is prefilled with the last Round's settings of the same mode.

- **Mode**: Deathmatch or Battle Royale.
- **Deathmatch fields**: time limit.
- **Battle Royale fields**: an ordered list of Zones, each a typed name plus the Rotation number it closes on; the living count that triggers the Final arena; the Final arena's name (a typed place name). Battle Royale has no time limit.
- The Rotation length is fixed at five minutes and is not a field.

### Start Round

- One button. The confirm step shows the mode and the Roster count.
- Refused while a Round is running (including Wrap-up), and when the Roster has fewer than two players. The refusal says why.
- On confirm, Rotation zero fires at once. There is no scheduled start and no countdown.
- Every Round starts with every Roster player alive, Kills at zero and a fresh ring. Only the Roster carries over from earlier Rounds.

### Pause and Resume

- **Pause**: offered In play and in a Safe period. Not offered in the Final arena or Wrap-up, where the clock is already stopped. On press: the clock halts, nobody has a Target, no scan is accepted, every player gets a Pause message and the TV board shows "PAUSED". HQ entry, Change puller and Revive stay open.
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

- **Search**: matches as the GM types, on any part of the name, ignoring case. Every match is a row with the full name and its state. There is no further tiebreaker; the GM asks the player, who can read their own Roster name off their phone.
- **Player states shown**:
  - alive;
  - dead (in Deathmatch shown as in Jail until Returned; in Battle Royale an NPC). A scanned death shows how and when, e.g. "scanned by Ana, 21:42", so a GM seeing a scanned player at the desk does nothing;
  - waiting: a Deathmatch player marked Returned, or a late joiner, who joins the ring at the next Rotation;
  - waiting for the next Round: a late joiner in Battle Royale or in any Wrap-up.
- **Action per row**: Enter death (alive players), Returned (dead Deathmatch players), Revive (dead players), plus Rename, Ask again and Remove.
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

- Offered on any death of the current Round, scanned or entered, until Confirm result.
- The GM picks a new puller from the same choices as HQ entry, including "no Kill".
- Moves or removes the Kill credit only; the ring is not touched. The old and the new puller are both told (see Message catalogue).
- Once a Deathmatch player is marked Returned, Change puller to "no Kill" is the only fix left for that death.

### Revive

- Offered on a player who is currently dead, in either mode, until Confirm result. Not offered once a Deathmatch player is marked Returned.
- Deletes the player's current death and its Kill. The player is told they are alive and rejoins the ring at the next Rotation. The old ring is not rebuilt: the Hitman who inherited a Target keeps it until then.
- In a Battle Royale Wrap-up reached because the ring was down to one, reviving the last death puts the Round back into play at a fresh Rotation.

### Returned (Deathmatch)

- A Returned button on each dead player of a Deathmatch Round.
- A tap puts the player in the ring at the next Rotation; the bot tells them to wait at HQ for their Target. The system does not track the Jail.
- A mistaken tap can be undone until that Rotation fires.

### Wrap-up and Confirm result

- Wrap-up starts when a Deathmatch Round reaches its time limit, when a GM presses End Round now, or when a Battle Royale ring is down to one outside the Final arena.
- In Wrap-up nobody has a Target and every scan is refused. HQ entry, Change puller and Revive stay open for pulls made before play stopped. The bot tells everyone time is up and to report to HQ if they were pulled.
- **Confirm result** (Wrap-up or Final arena; confirm tap): ends the Round and locks it. The result is announced on the bot and the TV board: the top Kills in Deathmatch; in Battle Royale the winner (the last player alive), or no winner if it was ended early. In the Final arena this is the button that confirms the winner.
- After Confirm result nothing about that Round is editable and it cannot be reopened. The state returns to No Round and its result stays viewable on the panel.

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

- One TypeScript process holds the Telegram bot, the admin panel and the TV board, deployed to Google Cloud Run in region `us-west1`.
- Pinned to exactly one instance (minimum and maximum one), so the Rotation clock runs in-process. The instance is always on for the night and for any deployed test run, and scales to zero otherwise. Always-on must keep CPU allocated between requests, since the clock runs with no request in flight.
- Suggested libraries: grammY for the bot, Hono for the web server.
- Expected to stay inside Google Cloud's free tier; the current free-tier figures have not been checked.

### Bot transport

- One bot token. Webhook on Cloud Run; long polling on localhost.
- Running locally takes the bot away from the deployed service until the next deploy or restart re-registers the webhook. Nobody runs localhost during a deployed test or on the night. The deployed service registers its webhook at startup.

### Web pages

- A React app built with Vite. The service serves its static files, so there is still one deployable.
- Two entry points: the admin panel (passcode) and the TV board.
- No WebSockets: they cost the same and Cloud Run cuts connections at 60 minutes. Both pages poll (see Live updates).

### Rotation clock and timed work

- The clock is computed from stored times, never kept only in memory, so a restarted instance resumes on the original five-minute grid.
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

- Messages go through one in-process send queue paced within Telegram's rate limits, so a whole-Roster broadcast (up to 50 messages) arrives within a few seconds.
- Target messages: after a restart or a failed send, the bot re-sends the current Target to every player not yet sent this Rotation's, and drops older unsent ones. This needs a per-player record of the last Rotation whose Target message was delivered.

### Datastore

- Firestore in `us-west1`. Its location cannot be changed after creation, so settle the region before the real database is created.
- The Firestore emulator on localhost (needs Java).
- A Cloud Storage bucket for photos was planned; the Roster holds no photo, so no bucket is used.

### Proposed data model

Proposed, minimal. It stores what the decided behaviour needs; the rules themselves are in Game engine rules and QR token mechanics.

`players/{telegramUserId}`: one document per Telegram account.

| Field | Purpose |
| --- | --- |
| `chatId` | where the bot sends messages |
| `name` | Roster name as typed |
| `nameKey` | name lowercased with spaces removed, for the uniqueness check |
| `onRoster` | false while the join is unfinished, after Ask again until a name is typed (the old name stays shown), and after Remove |
| `joinState` | where the player is in the bot's join conversation (see Join flow) |
| `joinedAt` | when the name was accepted |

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

`rounds/{roundId}/participants/{telegramUserId}`: one per player in the Round.

| Field | Purpose |
| --- | --- |
| `state` | alive, dead, waiting (Returned or late joiner, joins at next Rotation), removed |
| `returnedAt` | DM: set by Returned, cleared by undo |
| `kills` | running Kill count, updated with each death record |
| `recentHitmen` | `{hitmanId, rotation}` entries for the current Rotation and the two before, for the HQ entry choices |
| `targetSentRotation` | last Rotation whose Target message was delivered, for the re-send rule |

`rounds/{roundId}/deaths/{deathId}`: one per recorded death. Revive deletes it.

| Field | Purpose |
| --- | --- |
| `playerId` | the dead player |
| `pullerId` | credited Hitman, or null for "no Kill" and arena deaths |
| `source` | scan, HQ or arena |
| `recordedAt`, `rotation` | time and Rotation of recording |

`codes/{token}`: the one-use QR tokens; fields as QR token mechanics needs (owner, Hitman at mint time, minted time, used).

`config/current`: `currentRoundId`, and `lastSettings` per mode for prefilling the setup form.

Every write that a rule guards (a death, a Revive, a Returned, a Round control) runs as a Firestore transaction that re-checks the guard, which is how first write wins holds even across a redeploy overlap.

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
| Public base URL | used to register the webhook on Cloud Run |
| Transport | webhook (Cloud Run) or polling (localhost) |
| Firestore project, or emulator host | emulator on localhost |

Secrets are not committed. Proposed: Cloud Run environment variables backed by Secret Manager; a git-ignored `.env` on localhost.

## Live updates

- **TV board**: decided. It re-fetches every few seconds (proposed: 3 seconds) and counts the timer down in the browser from a server-given end time. No WebSockets.
- **Admin panel**: not decided. Proposed: the same polling as the TV board (every few seconds), plus an immediate refresh after the GM's own action, so that a second GM's change shows within seconds and a refusal ("already dead: scanned by Ana, 21:42") always reflects the latest state.
- Proposed, to keep reads cheap: the service keeps a Firestore listener on the current Round's documents and serves both pages from that in-memory copy, so each poll costs no Firestore reads and the copy stays right whichever instance wrote.

## Operations on the night (provisional)

### Hard dependencies

- **Internet is a hard dependency.** The system is cloud-hosted, because players' phones need Telegram whatever is hosted.
- Players reach Telegram on their own mobile data. Venue Wi-Fi only carries the HQ laptops and the TV. That gives two failures:
  - **venue link down**: HQ and the TV are blind, the field plays on normally;
  - **service down**: everyone is blind; no scans, no messages, no panel.
- HQ laptops fall back to a phone hotspot.

### Deployment

- Deploy the single service to Cloud Run with exactly one instance and always-on set, before the night. Check the instance count is one.
- The deployed service registers the Telegram webhook at startup.
- Do not run a localhost copy against the real bot token on the night: it takes the bot away from the deployed service.
- A redeploy mid-Round is safe by design: the clock resumes on its grid, Target re-sends cover missed messages, and the board reconnects by itself.

### Before each Round

- Do the advised Roster check: look for bad or near-duplicate names and fix them with Rename or Ask again.
- Check the setup form (prefilled from the last Round of the same mode): time limit for Deathmatch; Zones, closing Rotations, arena trigger count and arena name for Battle Royale.
- Check the TV board is showing and connected.
- Start, and read the confirm step's mode and Roster count before confirming.

### Service outage procedure

1. Play on for an outage shorter than one Rotation. If it runs longer, GMs whistle a freeze. With the service down, the whistle is the only signal.
2. Pulls during the outage still count, but only on the Target the Hitman was last sent. The dead player walks to HQ.
3. HQ writes each death on the paper log: dead player and puller (or "no Kill").
4. Scans made during the outage are not trusted: when Telegram re-delivers them, the bot refuses any scan whose tap is more than 30 seconds old (see Scan refusals). The paper log is the only record for the outage.
5. When the service is back (Cloud Run restart, or a redeploy):
   - the Rotation clock resumes on its original five-minute grid; Rotations missed while down collapse into one reshuffle on boot;
   - the bot re-sends the current Target to every player not yet sent this Rotation's, and drops older unsent ones;
   - the TV board reconnects by itself.
6. If GMs froze play, a GM presses Pause on the panel so players get the Pause message and the board shows "PAUSED".
7. Enter the paper log through HQ entry, one death at a time, picking the puller from recent Hitmen or "someone else" for older pulls. A late entry removes the dead player from the ring when it is entered; a Hitman sent that dead player meanwhile loses that Rotation.
8. Press Resume. The panel advises entering the paper log first but does not require it.
9. If the Round cannot continue, use End Round now. There is no void.

### Venue-link drop procedure (service fine)

1. No Pause. The field plays on and scans keep working.
2. HQ moves its laptops to a phone hotspot. While HQ is offline, it logs deaths on paper.
3. The TV keeps counting down from the last end time it got and shows "connection lost".
4. When HQ is back online, enter the paper log through HQ entry. First write wins: a death already recorded by a scan is refused with the record shown, and the GM moves on.

## Testing and rehearsal

### Local dev rehearsal

There is no organised rehearsal with GMs or stand-in players. The developer runs a local dev rehearsal on a localhost instance and owns its timing, phones and drill order. Its checklist is `.scratch/night-game/test-checklist.md`, to be run in order. It needs three Telegram accounts (one on an Android phone) and the admin panel and TV board open. It covers:

1. **Android phone, first**: the camera scan of a code opens Telegram and records the Kill; a scan in the dark at a dimmed screen; whether a screenshot of the code is blocked; whether a Target's name shows on the lock screen (also on an iPhone; Telegram spoiler formatting on the name is the fallback). If the Android scan fails, the Mini App scanner has to be built.
2. **Joining**: join, duplicate name refused, Ask again, rename to a taken name refused.
3. **Deathmatch Round**: Round start and the board, a Rotation after five minutes, a scan Kill and its board update, every scan refusal, Returned, HQ entry with a puller and with "no Kill", Change puller, Revive, two GMs entering the same death at once, Pause and Resume, a late joiner, Remove, time limit into Wrap-up, Confirm result locking the Round.
4. **Battle Royale Round**: Roster carries over and Kills do not, Zone warning and closure, a permanent death with no Returned button, a late joiner told to wait for the next Round, Safe period, Final arena with GM-recorded deaths, Confirm result naming the last player alive.
5. **Cloud Run**, on the deployed service: reply after idle, three Rotations firing on time with nothing touched, a redeploy mid-Round (next Rotation on time, no missed or doubled Target messages, board reconnects, Kills kept), instance count exactly one, a 50-message burst arriving within a few seconds, the passcode working on the real URL.

### Untested before the night

- The venue's internet.
- GMs' first use of the admin panel, which will be on the night.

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
4. **Final arena.** Scans and Show my code in the Final arena are refused (arena pulls are not Kills), but the settled refusal wording says "Nobody is fair game right now", which is false in the arena. Wording needed for both phones and for Show my code. (Battle Royale additions, Bot message voice)
5. **Owner told "still alive" when they were really pulled.** A code minted after a Rotation for a pull made before it is refused as "Not your Target", which tells the owner "You're still alive. Move." The settled rule says that death goes to HQ entry. The owner's line, or a separate refusal, needs deciding. (Scan refusals and code lifetime)
6. **Name of the code command** (prototypes used `/code`), and whether Show my code should also be a persistent reply-keyboard button so a player can find it in the dark without scrolling to the Joined message. (Join flow, QR scan mechanics)
7. **`/start` and free text from a player already on the Roster**, in each state: show their status, repeat the join confirmation, or ignore. Also whether a scanned `/start <token>` from someone not on the Roster should also start the join flow. (Join flow)
8. **Re-sending the current Target on request.** No command exists to see one's Target again after losing the message. (Bot message voice)
9. **Confirmation after an "Ask again" retype**, and its wording. (Join flow, Same and unknown names)
10. **Name validation beyond uniqueness**: maximum length, empty or emoji-only names, trimming. Also confirm that a player's own current name does not count as taken on an "Ask again" retype. (Same and unknown names)
11. **Remove and inherited Target wording.** The Hitman of a removed player gets their Target at once; the only settled wording ("Your last Target is already down") speaks of a death. Confirm it or write a variant. (GM round controls, Bot message voice)
12. **HQ entry where the credited puller is also the current Hitman.** Two messages (Kill recorded at HQ, then Inherited Target) or one combined message like the scan's. (Death registration at HQ)
13. **Revive and the puller.** A Revive deletes the death and its Kill; whether the puller is told their Kill was removed (as on a Change puller) is not stated. Also whether an undone Returned tap messages the player. (Death registration at HQ)
14. **Resume variants.** What a player not in the ring (dead, NPC, waiting) gets on Resume (proposed: the first line only), and what everyone gets when a Pause during a Safe period ends (the Safe period restarts; no Target is assigned). Also the message when a Revive in a Battle Royale Wrap-up puts the Round back into play at a fresh Rotation. (GM round controls, Outage recovery)
15. **Zone message edge cases**: a Rotation that carries both a closure and the next warning (order of lines), and whether a hold after a warning has gone out is announced or the warning simply repeats before the new closure. (Battle Royale additions, GM round controls)
16. **Ring of one in Deathmatch.** When a scan or entry leaves one player in the ring, their inherited Target would be themselves. What the bot sends is not decided. (Target assignment rules)
17. **Deathmatch result**: how many ranked lines the bot shows (the example shows three; the TV board shows eight) and how ties are shown. (Bot message voice, GM round controls)
18. **Deleting the code photo** after a Kill, cancellation or expiry (research suggests it; `deleteMessage` allows it within 48 hours). (QR scan mechanics)
19. **Lock-screen preview.** If the rehearsal shows the Target name in notification previews, spoiler formatting on the name is the fallback; untested on either platform. (Bot message voice, Rehearsal plan)
20. **Telegram rate limits and failed sends.** Neither the tickets nor the research state Telegram's send-rate limits for a 50-message Rotation burst, nor what to do for a player who has blocked the bot (sends will fail every Rotation; the "re-send unsent Targets" rule would retry them). (Outage recovery, Hosting and stack)
21. **Mini App scan time.** If the Mini App fallback is built, which timestamp the 30-second rule uses on that path (`web_app_data` message date, or server receipt of an `initData` post). (Scan refusals and code lifetime)

### Admin panel, TV board, architecture and operations

1. **Admin panel live updates**: how the panel stays current is not decided; polling is proposed above. (Hosting and stack)
2. **Admin session**: how the shared passcode is kept between page loads (cookie, lifetime, logout) and whether it can be changed on the night. (Roster and onboarding)
3. **TV board access**: whether the TV board URL is behind the passcode or open. It shows nothing secret, but a public URL lets anyone watch. (TV board content)
4. **TV board between Rounds**: what the board shows before the first Round and after Confirm result until the next Start (the last result, or a holding screen). (TV board content, GM round controls)
5. **Announcement lifetime**: how long a Zone closure or other announcement stays in the slot before it clears. (TV board content)
6. **Deathmatch count alive on the board**: the board decision gives a count alive for Battle Royale only; the test checklist expects one in Deathmatch too. (TV board content, test checklist)
7. **Kills credited after the freeze**: this spec has the board show Kills credited by HQ entry or Change puller after the Safe period or during Wrap-up even under the "final" mark; confirm that, or freeze the displayed counts. (Battle Royale additions, TV board content)
8. **Deathmatch tie** at Confirm result: what the board and bot announce when two players share the most Kills. (GM round controls)
9. **Confirm result in the Final arena with more than one survivor**: whether it is refused, or ends with the GM's pick or no winner. (Battle Royale additions, GM round controls)
10. **Controls in states the decisions do not mention**: End Round now while Paused or in the Final arena; Close or Hold Zone while Paused; Returned in Wrap-up; HQ entry in the Final arena for pulls made before the Safe period; Revive of an arena death. The availability table takes a reading for each. (GM round controls, Death registration at HQ)
11. **First write wins beyond deaths**: decided only for recording the same death twice; this spec applies it to every control. (Death registration at HQ)
12. **Hold Zone after its warning is out**: whether the warning is repeated at the new warning Rotation. (GM round controls)
13. **Missed Rotations and the Zone schedule**: when Rotations missed in an outage collapse into one, whether Zone closures and warnings scheduled on the skipped Rotations fire at that one Rotation or are pushed back, and how the Rotation number advances. Likewise a Deathmatch time limit that passes during an outage. (Outage recovery)
14. **Pause during a service outage**: GMs may whistle a freeze while the service is down, but the system can only record a Pause from when a GM presses it, so the time limit is shifted only by the recorded Pause. Whether that is accepted. (Outage recovery)
15. **No hand-add of a player**: the early decision let a GM add a Roster entry by hand; with joining in the bot and no photo, an entry without a Telegram link could get no messages, so this spec has no Add control. Confirm. (Roster and onboarding, Join flow)
16. **A removed player who rejoins mid-Round**: whether Kills they made earlier in the same Round are theirs again once they rejoin. (GM round controls)
17. **HQ entry on a waiting late joiner**: whether a Deathmatch late joiner waiting for the next Rotation can be entered as dead, as a Returned player cannot. (Death registration at HQ, GM round controls)
18. **Automated tests**: the decisions set no minimum. Candidates are the Rotation driver (grid, Resume, missed-Rotation collapse, no double Rotation) and the first-write-wins guards. (Rehearsal plan)
19. **Configuration**: environment variable names and whether Secret Manager is used. (Hosting and stack)
20. **Free tier**: the current Cloud Run and Firestore free-tier figures were never checked against an always-on instance and polling pages. (Hosting and stack)
