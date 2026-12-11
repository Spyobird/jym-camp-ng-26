# Revised Handler voice: "47" and the ICA

Type: task
Status: resolved
Blocked by: 16, 47

## Goal

The bot's messages carry the user's revised wording of 2026-12-11 ([bot-message-voice.md](../prototypes/bot-message-voice.md), revised in place). The Handler now addresses every player as "47" and names the agency "the ICA". The spec's Message catalogue and `src/bot/messages.ts` say the same thing, line for line.

No rule, trigger, recipient or message count changes. This is wording only. No ADR or GLOSSARY change is needed: `47`, `the ICA` and `agents` are player-facing flavour, not domain terms, and HQ stays the place players report to.

## The revised sheet predates two decisions

The user revised the old sheet, written before [ADR 0003](../../../docs/adr/0003-roster-from-namelist-with-registration-photo.md). Where the two disagree, the ADR and the current spec win, and the user's new phrasing is fitted to them:

1. **Join prompt and Ask again** ask for "first name and surname initial" on the sheet. Names now come from the Namelist, so both ask for the name as signed up. The greeting and the apology are the user's.
2. **Name already taken** is on the sheet but no longer exists. Ignored.
3. **Kill by scan** is one message with the new Target on the sheet. It stays two messages; the new Kill line is used.
4. **Inherited Target**: the sheet keeps the old order and adds a colon. The spec's reordered line stays as it is (the reorder stops a photo being read as the dead Target's).

## Wording

`47` and `the ICA` are literal text, sent to every player as written. `Ana L`, `Ben K`, `Dee M`, `Field`, `45 minutes` and `5 minutes` (the Rotation length, ticket 49) are stand-ins, as in the spec. Lines not listed here do not change.

| Message | New wording |
| --- | --- |
| Join prompt | `🕶 Good day, 47.`<br>`To get your initialisation out of the way, please provide your name, the way you signed up for camp.` |
| Joined | `🕶 Welcome to the ICA, Ana L.`<br>`Sit tight until the Round starts. If someone pulls your sash, tap Show my code and let them scan it. Keep our honour sacred.` |
| Ask again | `🕶 Apologies 47, the ICA can't match you to your file. Give me your name again, the way you signed up.` |
| Late joiner, Deathmatch | `🕶 You're on the books, Ana L. A Round is already running. Your first Target will be given at the next Rotation.` |
| Late joiner, Battle Royale or Wrap-up | `🕶 You're on the books, Ana L, but this Round is closed to new agents. You'll begin in the next one.` |
| Removed from the Roster | `🕶 47, the ICA has pulled your file. If that's a mistake, send /start and give me your name again.` |
| Round start, Deathmatch | `🎯 Deathmatch is live, 47. I repeat, we are live.`<br>`45 minutes, most Kills wins. Expect a new Target every 5 minutes.`<br>`Your Target: Ben K` |
| Round start, Battle Royale | `🎯 Battle Royale is live, 47. One life, last one standing wins.`<br>`New Target every 5 minutes. Zones will close, so pay attention to my warnings.`<br>`Your Target: Ben K` |
| Target on a Rotation, when the Target block is the whole message | `🎯 47, here is your new target:`<br>`Dee M` |
| Kill by scan | `✅ Ben K is down. Well done, 47. That's 3.` |
| Kill recorded at HQ | `✅ The ICA has confirmed it: Ben K is down. That's 3. Keep going, 47.` |
| Show my code caption | `💀 Ana L`<br>`That's it, 47. Hold this up for your Hitman's camera. It burns in 2 minutes.` |
| Death, Deathmatch | `💀 You're down, 47.`<br>`Report back to HQ now. Hands off every sash until you're back.` |
| Death, Battle Royale (NPC) | `💀 You're down, 47.`<br>`Report back to HQ. You're an NPC for the rest of this Round: sash stays on, and you can't kill or be killed.` |
| Returned from Jail | `🕶 Welcome back, 47. Stay at HQ. Your Target arrives at the next Rotation.` |
| Revive | `🕶 HQ has struck your death from the record. You're alive, 47. Target arrives at the next Rotation.` |
| Scan refused, Not your Target, to the Hitman | `❌ No Kill. Ben K is a non-target. Leave them be.` |
| Scan refused, Not your Target, to the owner | `❌ That scan didn't count. You're still alive, 47. Get back to business.` |
| Scan refused, Code expired or used, to the Hitman | `❌ That code is dead. Have your target show a fresh one.` |
| Scan refused, Safe period, Pause or Wrap-up, to the Hitman | `❌ CEASEFIRE. Stand down for the time being, 47.` |
| Show my code refused, Already dead | `💀 You're already down, 47. Nothing to show.` |
| Zone warning (one Zone; two or more say "close") | `⚠️ Field closes in 5 minutes. Begin your evac now, 47.` |
| Pause | `⏸ ROUND PAUSE. Hold where you are, 47. Nobody is fair game. If your sash was pulled before now, report to HQ.` |
| Resume | `▶️ We are live again, 47.` |
| Wrap-up | `⏹ Time's up, 47. Stand down. If your sash was pulled and never scanned, report to HQ now. Results soon.` |
| Result, Deathmatch, first line | `🏆 Round over. Here's how you fare against the other agents:` |

### The two Target blocks

The sheet has two forms and both are kept, as written:

- **Long form**, `🎯 47, here is your new target:` then the name: a Target message with nothing above the Target block. That is a Rotation tick with no Zone line, and a Target re-sent after a restart or a failed send.
- **Short form**, `🎯 New Target` then the name (unchanged): the Target block under another line of the same message (a Zone warning, a Zone closure, Resume), and the new Target sent as its own message right after a Kill by scan.

In every short-form case the line before it has just addressed the player, so "47" is not said twice running.

### Changes made to the user's text

- `fair` is corrected to `fare` in the Deathmatch result.
- Trailing spaces at the ends of two Round start lines are dropped.

## Scope

- `.scratch/night-game/spec.md`: the "Wording." paragraph (47 and the ICA are literal), Voice rule 1, every Wording cell above, the two Target blocks, and Open questions.
- `src/bot/messages.ts` and whatever composes the Target block, plus every test that asserts the old text.
- `CHANGELOG.md`, a `Changed` entry.

Out of scope: the resolved tickets that quote the old wording (they are history), the lines the sheet does not list, and the HTML prototype.

## Open, for the user

1. `target` is lower case in three new lines ("here is your new target:", "a non-target", "Have your target show") while every other line writes Target. Carried as written.
2. The Join prompt and Ask again above are the user's phrasing fitted to the Namelist by the agent. Confirm or reword.
3. The lines the sheet does not list keep their old wording and do not say "47": the name-search replies, Already claimed, Already on the Roster, the Final arena refusals and the two "not in play yet" code refusals.
4. "CEASEFIRE. Stand down for the time being" is also what a Hitman gets in a Wrap-up, when play will not start again.

## Comments
