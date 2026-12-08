# Change puller, Revive, Returned and its undo

Type: task
Status: resolved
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

- [x] Unit test: Kill counts after each correction: puller A → B; A → "no Kill"; "no Kill" → B; on a past death of a Deathmatch player who has died twice.
- [x] Unit test: Change puller sends the right line to each puller with their new count, nothing to the dead player, and leaves the ring unchanged.
- [x] Unit test: Change puller is not offered on an arena death.
- [x] Unit test: Revive deletes the current death, lowers the puller's count, makes the player Waiting, leaves the ring as it is; the player joins at the next tick.
- [x] Unit test: Revive is refused after Returned; a second Revive on the same player is refused as stale.
- [x] Unit test: Returned is refused in Battle Royale and in Wrap-up; Undo Returned is refused after the tick has put the player in the ring.
- [ ] Integration test (emulator): two GMs press Revive on the same player at once → one Revive, one count change.
- [ ] Manual, localhost, [test-checklist.md](../test-checklist.md) line 35: GM presses Returned for a dead player → they get the Returned message, then a Target at the next Rotation.
- [ ] Manual, line 38: GM uses Change puller on a "no Kill" death → the Kill moves; the new puller is told with their count.
- [ ] Manual, line 39: GM uses Revive on a death → the player gets the Revive message and is back at the next Rotation.

## Open questions

- **Revive and the puller; undo Returned** (spec Open questions, bot 13): build to this default: neither the puller (on a Revive) nor the player (on an undone Returned) is messaged. A default the user may overturn.
- **Revive in the Safe period or the Final arena** (engine 6): handled in [Final arena triggers and the Safe period](37-safe-period.md) and [Final arena: arena deaths and confirming the winner](38-final-arena.md).

## Comments

Built without the Firestore emulator and without Telegram. Pure commands in `src/engine/corrections.ts`: `changePuller(game, { deathId, pullerId })`, `revive(game, playerId)`, `markReturned(game, playerId, now)`, `undoReturned(game, playerId)`; `currentDeath(game, playerId) -> [deathId, Death] | undefined` exported from `src/engine/death.ts` (recordDeath uses it too). Messages `returnedFromJail`, `revived`, `killTakenAway`, `killGiven` in `src/bot/messages.ts`. Routes: `POST /api/admin/deaths/:id/puller` `{ pullerId: string | null }`, `POST /api/admin/players/:id/revive`, `/returned`, `/undo-returned` (409 `{ error }` on refusal). `/api/admin/state` deaths now carry `id` and `hitmen` (the picker choices); roster rows carry `returned`. Panel: Returned/Revive on dead rows, Undo Returned on Returned rows, "(Returned)" after the state, Change puller in the death list (not on arena deaths) reusing WhoPulled.

Not verified:
- **Firestore code never run.** `Outcome.deaths` now takes `null` to delete a record (Revive); `runCommand` turns that into `t.delete`. The emulator race test (two GMs Revive at once) is in `src/store/rounds.test.ts` and skips without `FIRESTORE_EMULATOR_HOST`, so that box stays unticked. Manual lines 35, 38, 39 not run; the panel builds but was not looked at in a browser.

Decisions for later tickets:
- Refusal texts (defaults): `Not offered: the Round is <state>.` (also for Returned in Battle Royale), `That death is no longer on the record.`, `An arena death carries no Kill.`, `Already credited to <name>.` / `Already no Kill.` (a stale repeat of the same Change puller), `That puller is not on the Roster.`, `Not dead: <name> is <state>.`, `Returned: Change puller to "no Kill" is the only fix left for that death.`, `Not Returned and waiting: <name> is <state>.`
- Undo Returned's stale check is the participant's own state (`waiting` with `returnedAt` set), not `returnedRotationFired`: the tick turns them `alive`, so the undo is refused after it. `rotationStep` leaves `returnedAt` set on the now-alive player; only "waiting with returnedAt" means Returned.
- After Returned, Change puller still offers every choice (the spec's "only fix left" read as: Revive is gone, Change puller stays).
- Change puller's picker lists the dead player's recent Hitmen relative to the current Rotation, even for a past death; older pulls go through "someone else".
- Revive in Battle Royale (reopening Wrap-up, the living count), in the Safe period and the Final arena is left to tickets 35, 37, 38: `revive` today just makes the player waiting in any offered state.
