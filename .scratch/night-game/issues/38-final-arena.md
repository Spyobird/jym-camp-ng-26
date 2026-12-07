# Final arena: arena deaths and confirming the winner

Type: task
Status: open
Blocked by: 37

## Goal

At the tick after the Safe period the Final arena starts: no ring, no clock, no Targets, and everyone is told. A GM at the arena taps each dead player on the panel (no puller, no Kill), and Confirm result ends the Round and names the winner.

**Do not start this ticket until the user answers the blocking question under Open questions (Engine 5 and admin 9).**

## Scope

Vocabulary is in [GLOSSARY.md](../../../GLOSSARY.md); the rules are in [spec.md](../spec.md).

**Conventions this ticket relies on** (from the ticket plan):

- Every state-changing action goes through `runCommand` in `src/store/`: one Firestore transaction, a pure engine function, then either a refusal (reason plus current state) or writes plus outbound messages. New rules are pure functions in `src/engine/` with vitest unit tests.
- Deaths are recorded by the shared pure `recordDeath(state, {playerId, pullerId | null, source, at})` from [Death by scan](27-scan-kill.md): first write wins, death record, Kill credit, ring repair, and the death message for the mode. Only a phase with Targets sends an Inherited Target, so the Final arena sends none.
- Phases and the availability table are in `src/engine/phase.ts` ([Rotation clock, phase transitions and control availability](20-round-clock-and-phase-rules.md)); the panel shows only available controls and `runCommand` re-checks.
- The living count is the function from [Battle Royale Round](35-battle-royale-round.md): players In ring or Waiting.
- Message text lives in `src/bot/messages.ts`. "Everyone" is every Roster player in any state, NPCs included.
- The TV board is one pure view function over the cached state ([TV board](25-tv-board.md)).

**Start of the Final arena** (the Safe period branch of the Rotation step, at the tick after the Safe period started):

- The phase becomes Final arena. The ring and the Rotation clock stop: no further tick fires, no Targets are assigned, any survivor may pull any other. Step 1 of that step still runs, so a player revived during the Safe period joins as a survivor.
- One message to everyone, NPCs included, verbatim, arena name filled in:

```
⚠️ Final arena is live. No more Targets. Every survivor is fair game. The GM at the Basketball Court has the last word.
```

**Arena death** (Final arena only; no confirm tap; spec, Admin panel, Arena death):

- Offered on every living player (In ring or Waiting).
- Records a death through `recordDeath` with source arena, no puller, no Kill. The player becomes an NPC and gets the Battle Royale death message: `💀 You're down.` / `Report to HQ. You're an NPC for the rest of this Round: sash stays on, and you can't kill or be killed.`
- First write wins: a second tap on the same player (two phones) is refused with the existing record shown.
- Shown in the death list with source "arena". No Change puller on an arena death (it never carries a Kill).

**Rules in the Final arena** (spec, Battle Royale rules, Final arena; Control availability):

- The living count reaching one does not end play. No arena time limit and no tie rule; a simultaneous pull is the arena GM's call.
- Pause is not offered. End Round now is offered (confirm tap; enters Wrap-up with reason end Round now, so the result has no winner). HQ entry is not offered. Change puller (on non-arena deaths) and Revive are offered. Confirm result is offered.
- A Revive in the Final arena makes the player a survivor at once, with no Target (spec's reading, see Open questions).
- The count trigger and Zones no longer apply.

**Confirm result in the Final arena** (confirm tap): ends the Round as in [Wrap-up (time limit, End Round now) and Confirm result for Deathmatch](30-wrap-up-and-confirm.md), with the Battle Royale result messages from [Battle Royale Round](35-battle-royale-round.md): one living player is the winner, `🏆 Round over. Last one standing: Cal W.` What happens when not exactly one player is living is the blocking question.

**Final arena refusals** (replace the wording [Show my code](26-show-my-code.md) and [Death by scan](27-scan-kill.md) use in the Final arena; the checks and their order do not change, only the lines sent when the phase is Final arena). New Handler-voice lines, defaults, not in the spec, flagged for the user to review:

- Scan, to the Hitman: `❌ No Kill. Targets are over. The arena GM has the last word.`
- Scan, to the code's owner: `❌ That scan didn't count. The arena GM has the last word.`
- Show my code: `🕶 No codes in the arena. The GM there has the last word.`

The Safe period, Pause and Wrap-up keep the settled lines.

**TV board, Final arena row** (extend the view from [TV board](25-tv-board.md)):

- Announcement: "Final arena: Basketball Court, no Targets" (arena name filled in).
- Timer shown stopped, caption "clock stopped".
- The count of survivors, never their names.
- Top Kills marked "final".

## Not in scope

- The triggers and the Safe period: [Final arena triggers and the Safe period](37-safe-period.md).
- The Battle Royale result messages and the living count: [Battle Royale Round: setup, NPCs, living count, last one standing](35-battle-royale-round.md).
- Any arena time limit, tie rule or arena location tracking (not in the spec).

## Spec sections

In [spec.md](../spec.md):

- Battle Royale rules: Final arena
- Domain model: Round (Final arena phase row and transitions); Final arena; Result
- Round lifecycle and the Rotation clock: Stopping play (last paragraph); Confirm result
- Admin panel: Control availability; Arena death (Battle Royale); Wrap-up and Confirm result (the Final arena sentence)
- Message catalogue: Battle Royale broadcasts (Final arena); Death, Battle Royale (NPC); Result, Battle Royale
- TV board: By Round state (Final arena row); Never shown (arena survivors)
- Open questions: Game engine rules 5, 6; Telegram bot 4; Admin panel 9, 10

## Acceptance

- [ ] Unit test: the tick after the Safe period sets the phase to Final arena, sends the Final arena message to everyone including NPCs, sends no Target, and no later tick fires.
- [ ] Unit test: an arena death records source arena, no puller, no Kill; the player is an NPC; Kill counts are unchanged.
- [ ] Unit test: a second arena death on the same player is refused with the first record.
- [ ] Unit test: the living count reaching one in the Final arena leaves the phase at Final arena.
- [ ] Unit tests on the availability table in the Final arena: Pause and HQ entry refused; End Round now, Revive, Arena death and Confirm result available; Change puller refused on an arena death.
- [ ] Unit tests for Confirm result in the Final arena, per the user's answer to the blocking question.
- [ ] Unit tests: a scan and a Show my code tap in the Final arena get the new lines above.
- [ ] Unit test for the board view's Final arena row: survivor count shown, no names.
- [ ] Manual, localhost, [test-checklist.md](../test-checklist.md) line 56: the Final arena starts, nobody gets a Target, a GM records arena deaths on the panel, and no Kills are counted.
- [ ] Line 57 (with [Battle Royale Round](35-battle-royale-round.md)): the GM confirms the winner; the Round ends with the last player alive as winner, on the bot and the board.

## Open questions

- **Engine 5 and admin 9, Confirm result in the Final arena when not exactly one player is living: blocks this ticket.** Do not start until the user answers. When a simultaneous pull, or a GM tapping both, leaves none or several players living: is Confirm result refused until exactly one is living, does the GM pick the winner, or does the Round end with no winner? (The same answer should settle the no-living-player case flagged on [Battle Royale Round](35-battle-royale-round.md).)
- **Engine 6, Revive during the Final arena** (build to the spec's reading, "a revived Battle Royale player counts as living again at once"): the revived player is a survivor at once, with no Target. Note for the user: the settled Revive message ends "Target arrives at the next Rotation", which is untrue in the arena. Default: send it as written; the user may want a variant.
- **Bot 4, Final arena refusal wording** (default to build; the user may overturn it): the three new lines above.
- **Admin 10, HQ entry and Revive in the Final arena** (build to the availability table): HQ entry not offered; Revive offered.
- **Change puller on arena deaths** (build to the plan's reading): not offered. The spec disagrees with itself here: Ring rules, Change puller lists arena deaths, while Admin panel, HQ desk says arena deaths have no Change puller because they never carry a Kill.
