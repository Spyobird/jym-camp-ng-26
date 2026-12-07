# Bot messages, voice B (Handler)

Draft from the [Bot message voice](../issues/16-bot-message-voice.md) prototype. Names, counts, Zones and the arena are stand-ins. Text in [brackets] is a button under the message.

## Joining

**Join prompt** (to: player, after Start)

```
🕶 The agency has been expecting you.
What do they call you around camp? First name and surname initial, like "Sarah T".
```

**Name already taken** (to: player)

```
🕶 We already have a Sarah T on file. Give me your name again, with your full surname.
```

**Joined** (to: player)

```
🕶 You're on the books, Ana L.
Sit tight until the Round starts. If someone pulls your sash, tap Show my code and let them scan it. Die with dignity.
[Show my code]
```

**Ask again** (to: player, after a GM presses it)

```
🕶 HQ can't read your file. Give me your name again: first name and surname initial.
```

**Late joiner, Deathmatch** (to: player)

```
🕶 You're on the books, Ana L. A Round is already running. Your first Target arrives at the next Rotation.
```

**Late joiner, Battle Royale or Wrap-up** (to: player)

```
🕶 You're on the books, Ana L, but this Round is closed to new arrivals. You're in from the next one.
```

**Removed from the Roster** (to: player)

```
🕶 HQ has pulled your file. If that's a mistake, send /start and give me your name again.
```

## Round start and Targets

**Round start, Deathmatch** (to: everyone, with their first Target)

```
🎯 Deathmatch is live. 45 minutes, most Kills wins. Expect a new Target every 5 minutes.
Your Target: Ben K
```

**Round start, Battle Royale** (to: everyone, with their first Target)

```
🎯 Battle Royale is live. One life, last one standing wins. New Target every 5 minutes. Zones will close, so watch for my warnings.
Your Target: Ben K
```

**Target on a Rotation** (to: every living player, every 5 minutes)

```
🎯 New Target
Dee M
```

**Kill by scan, with inherited Target** (to: the Hitman who scanned)

```
✅ Ben K is down. That's 3.
🎯 New Target
Dee M
```

**Inherited Target after an HQ entry** (to: the dead player's current Hitman, who may not be the puller)

```
🎯 Your last Target is already down. New Target
Dee M
```

**Kill recorded at HQ** (to: the puller a GM credited)

```
✅ HQ confirms it: Ben K is down. That's 3.
```

## Dying and coming back

**Show my code** (to: player, caption under the QR)

```
💀 Ana L
Hold this up for your Hitman's camera. It burns in 2 minutes.
```

**Death, Deathmatch** (to: the dead player, scan or HQ entry)

```
💀 You're down.
Report to HQ now. Hands off every sash until you're back.
```

**Death, Battle Royale (NPC)** (to: the dead player, scan or HQ entry)

```
💀 You're down.
Report to HQ. You're an NPC for the rest of this Round: sash stays on, and you can't kill or be killed.
```

**Returned from Jail** (to: Deathmatch player, after a GM taps Returned)

```
🕶 You're back on the books. Stay at HQ. Your Target arrives at the next Rotation.
```

**Revive** (to: player whose death was a mistake)

```
🕶 HQ has struck your death from the record. You're alive. Target arrives at the next Rotation.
```

**Change puller, Kill taken away** (to: the old puller)

```
✅ Correction from HQ: Ben K was not your Kill. You're back to 2.
```

**Change puller, Kill given** (to: the new puller)

```
✅ Correction from HQ: Ben K was yours after all. That's 3.
```

## Scan refused

**Not your Target** (to: Hitman; also an NPC, or your own code)

```
❌ No Kill. Ben K is not your Target. Leave them be.
```

**Not your Target** (to: code's owner)

```
❌ That scan didn't count. You're still alive. Move.
```

**Code expired or used** (to: Hitman)

```
❌ That code is dead. Have them show a fresh one.
```

**Code expired or used** (to: code's owner)

```
❌ Your code burned out. Tap Show my code again.
[Show my code]
```

**Safe period or Pause** (to: Hitman)

```
❌ No Kill. Nobody is fair game right now.
```

**Safe period or Pause** (to: code's owner)

```
❌ That scan didn't count. If your sash was pulled before the stop, report to HQ.
```

**Scan arrived late** (to: Hitman)

```
❌ That scan reached me too late. Take Ben K to HQ to make it count.
```

**Scan arrived late** (to: code's owner)

```
❌ A scan of your code came in too late. If your sash was pulled, report to HQ.
```

**You are dead** (to: Hitman)

```
❌ No Kill. You're down yourself. If you pulled first, take it up with HQ.
```

**You are dead** (to: code's owner)

```
❌ That scan didn't count. If your sash was pulled, report to HQ.
```

**Show my code refused: already dead** (to: dead player or NPC)

```
💀 You're already down. Nothing to show.
```

**Show my code refused: no Round** (to: player)

```
🕶 No Round is running. You're on the books as Ana L.
```

**Show my code refused: Pause, Safe period, Wrap-up** (to: player)

```
🕶 Nobody is fair game right now. If your sash was pulled before the stop, report to HQ.
```

## Battle Royale broadcasts

**Zone warning** (to: everyone, in the Rotation message)

```
⚠️ Field closes in 5 minutes. Get out now.
🎯 New Target
Dee M
```

**Zone closure** (to: everyone, in the Rotation message)

```
⛔ Field is closed. Still open: Hall, Courtyard.
🎯 New Target
Dee M
```

**Safe period** (to: everyone, NPCs too)

```
⚠️ Ceasefire. No Kills for 5 minutes. Every Zone is closed. Get to the Basketball Court: the Final arena is next.
```

**Final arena** (to: everyone, NPCs too)

```
⚠️ Final arena is live. No more Targets. Every survivor is fair game. The GM at the Basketball Court has the last word.
```

## Stops and endings

**Pause** (to: everyone)

```
⏸ PAUSED. Hold where you are. Nobody is fair game. If your sash was pulled before now, report to HQ.
```

**Resume** (to: everyone, with a fresh Target)

```
▶️ Back on.
🎯 New Target
Dee M
```

**Wrap-up** (to: everyone)

```
⏹ Time. Stand down. If your sash was pulled and never scanned, report to HQ now. Results soon.
```

**Result, Deathmatch** (to: everyone)

```
🏆 Round over.
1. Cal W, 7
2. Ana L, 5
3. Dee M, 4
Your count: 5.
```

**Result, Battle Royale** (to: everyone)

```
🏆 Round over. Last one standing: Cal W.
```

**Result, Battle Royale ended early** (to: everyone)

```
⏹ Round over. Called early, no winner.
```
