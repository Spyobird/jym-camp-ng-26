# Change puller, Revive, Returned and its undo

Type: task
Status: open
Blocked by: 28

## Goal

GMs correct deaths on the admin panel (Change puller moves or removes a Kill; Revive strikes a wrong death) and respawn Deathmatch players with Returned, which a GM can undo until the next Rotation fires.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md).

**Conventions this ticket relies on**
- Pure rules go in `src/engine/`; every control runs through `runCommand` in `src/store/` (from [Set up and start a Deathmatch Round: Rotation zero and first Targets](23-start-deathmatch-round.md)): one Firestore transaction that re-checks the control's guard, calls the pure function, and gets back either a refusal (reason plus the current state, shown to the GM) or writes plus outbound messages. A second GM's stale press (Revive on a player already revived, undo after the tick) is refused with the current state shown.
- Whether a control is shown comes from `availableControls` in [Rotation clock, phase transitions and control availability (pure)](20-round-clock-and-phase-rules.md); the server re-checks.
- `participant.kills` is updated in the same transaction as every death delete (Revive) and puller change, so it always equals the number of death records crediting that player. A puller Not in this Round has no participant doc; count their Kills from the death records.
- Message text lives in `src/bot/messages.ts`. Every Kill message carries the running count after the change.
- Participant `state` is `alive`, `dead`, `waiting` or `removed`. Waiting players join the ring at the next Rotation tick, done by step 1 of the Rotation step in [Rotation driver: ticks every five minutes with new Targets](24-rotation-driver.md).

**Change puller**
- A button on each death in the death list, for any death of the running Round (scanned or entered, current or past) except arena deaths, which never carry a Kill. Offered In play, Paused, Safe period, Final arena and Wrap-up; never after Confirm result.
- The GM picks the new puller from the same choices as HQ entry (the dead player's recent Hitmen with Rotation labels, "someone else", "no Kill"); reuse the picker from [HQ entry, death list and first write wins](28-hq-entry.md).
- Moves or removes the credit only: update the death's `pullerId` and both pullers' `kills`. The ring is not touched, no Target is sent, and the dead player is not messaged.
- Messages:
  - old puller, if there was one: `✅ Correction from HQ: Ben K was not your Kill. You're back to 2.`
  - new puller, if there is one: `✅ Correction from HQ: Ben K was yours after all. That's 3.`
  Neither message names the other puller.
- After a Returned, Change puller to "no Kill" is the only fix left for that death.

**Revive**
- Offered on a player who is currently dead, either mode, In play, Paused, Safe period, Final arena and Wrap-up; never after Confirm result. Not offered once a Deathmatch player is marked Returned (they are no longer dead).
- Deletes the player's current death record and its Kill (the puller's `kills` goes down by one). The puller is not messaged (default, not in the spec; see Open questions).
- The player becomes Waiting and joins the ring at the next Rotation. The old ring is not rebuilt: the Hitman who inherited a Target keeps it until then.
- Revive clears any `returnedAt` left from an earlier Returned, so the player is not shown as Returned and waiting (needed by the HQ entry refusal and Undo Returned).
- Message to the player:
  `🕶 HQ has struck your death from the record. You're alive. Target arrives at the next Rotation.`

**Returned** (Deathmatch only)
- A Returned button on each dead player of a Deathmatch Round, In play and Paused. Not offered in Wrap-up, and never in Battle Royale.
- Sets the participant to `waiting` with `returnedAt` = now. They wait at HQ with no Target and join the ring at the next Rotation (after a Pause, that is the Resume tick). The system does not track Jail.
- Message to the player:
  `🕶 You're back on the books. Stay at HQ. Your Target arrives at the next Rotation.`
- **Undo Returned**: offered on a player marked Returned and still waiting, In play until the next Rotation fires, and while Paused. Sets them back to `dead` and clears `returnedAt`; their current death record is unchanged. No message (default, not in the spec; see Open questions). Once the tick has put them in the ring, Undo is refused as stale.

## Not in scope

- A Revive that reopens a Battle Royale Wrap-up, and the living count: [Battle Royale Round: setup, NPCs, living count, last one standing](35-battle-royale-round.md).
- Revive during the Safe period: [Final arena triggers and the Safe period](37-safe-period.md).
- Revive during the Final arena and arena deaths: [Final arena: arena deaths and confirming the winner](38-final-arena.md).
- Recording deaths and the death list: [HQ entry, death list and first write wins](28-hq-entry.md).
- Locking corrections at Confirm result: [Wrap-up (time limit, End Round now) and Confirm result for Deathmatch](30-wrap-up-and-confirm.md).

## Spec sections

In [spec.md](../spec.md):
- Ring rules: Change puller; Revive; Returned (Deathmatch respawn)
- Domain model: Player state within a Round (transitions); Death and Kill
- Deathmatch rules: Respawn
- Admin panel: Change puller; Revive; Returned (Deathmatch); Control availability (Change puller, Revive, Returned, Undo Returned rows); Several GMs at once
- Message catalogue: Codes, deaths and corrections (Returned from Jail; Revive; Change puller, both)

## Acceptance

- [ ] Unit test: Kill counts after each correction: puller A → B; A → "no Kill"; "no Kill" → B; on a past death of a Deathmatch player who has died twice.
- [ ] Unit test: Change puller sends the right line to each puller with their new count, nothing to the dead player, and leaves the ring unchanged.
- [ ] Unit test: Change puller is not offered on an arena death.
- [ ] Unit test: Revive deletes the current death, lowers the puller's count, makes the player Waiting, leaves the ring as it is; the player joins at the next tick.
- [ ] Unit test: Revive is refused after Returned; a second Revive on the same player is refused as stale.
- [ ] Unit test: Returned is refused in Battle Royale and in Wrap-up; Undo Returned is refused after the tick has put the player in the ring.
- [ ] Integration test (emulator): two GMs press Revive on the same player at once → one Revive, one count change.
- [ ] Manual, localhost, [test-checklist.md](../test-checklist.md) line 35: GM presses Returned for a dead player → they get the Returned message, then a Target at the next Rotation.
- [ ] Manual, line 38: GM uses Change puller on a "no Kill" death → the Kill moves; the new puller is told with their count.
- [ ] Manual, line 39: GM uses Revive on a death → the player gets the Revive message and is back at the next Rotation.

## Open questions

- **Revive and the puller; undo Returned** (spec Open questions, bot 13): build to this default: neither the puller (on a Revive) nor the player (on an undone Returned) is messaged. A default the user may overturn.
- **Revive in the Safe period or the Final arena** (engine 6): handled in [Final arena triggers and the Safe period](37-safe-period.md) and [Final arena: arena deaths and confirming the winner](38-final-arena.md).
