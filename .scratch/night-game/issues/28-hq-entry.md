# HQ entry, death list and first write wins

Type: task
Status: resolved
Blocked by: 24, 27

## Goal

A GM records a death at the HQ desk, picking the puller from the dead player's recent Hitmen, "someone else" or "no Kill". A second recording of the same death is refused with the first one shown. The HQ desk lists this Round's deaths.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md).

**Conventions this ticket relies on**
- Every state-changing action goes through `runCommand` in `src/store/` (from [Set up and start a Deathmatch Round: Rotation zero and first Targets](23-start-deathmatch-round.md)): one Firestore transaction that reads the Round, its participants and whatever else it needs, calls a pure engine function, and gets back either a refusal (reason plus the current state, shown to the GM) or writes plus outbound messages; it commits, then hands the messages to the send queue.
- The death itself is recorded by the pure `recordDeath` from [Death by scan: checks, Kill, ring repair, refusals on both phones](27-scan-kill.md): first write wins, death record, Kill credit, ring repair, `recentHitmen` update, the death message and the Inherited Target. Do not write a second death path.
- Whether a control is shown comes from `availableControls` in [Rotation clock, phase transitions and control availability (pure)](20-round-clock-and-phase-rules.md); the server re-checks inside `runCommand`.
- Message text lives in `src/bot/messages.ts`. Panel JSON is served under `/api/admin/*` (passcode session required); the panel polls `/api/admin/state` and refreshes after the GM's own action.
- A participant is In ring exactly when their id is in `round.ring`. Participant `state` is `alive`, `dead`, `waiting` or `removed`. A Roster player with no participant doc is Not in this Round.

**Enter death**
- Shown on the row of each player who is alive and In ring, while the Round is In play, Paused, in a Safe period or in Wrap-up. Not offered with No Round or in the Final arena.
- Refused, with the reason shown on the panel, when (re-checked in the transaction):
  - the player is already dead: show the existing record (puller or "no Kill", time, source), e.g. "Already dead: scanned by Ana, 21:42";
  - the player is a Deathmatch player marked Returned and waiting;
  - the player is waiting but not Returned (revived, or a Deathmatch late joiner): refused like Returned, reason "waiting, not in the ring yet" (default, not in the spec; see Open questions);
  - the player is Not in this Round;
  - no Round is running.
  The refusal wording on the panel is the builder's; the examples above are defaults, not in the spec.

**"Who pulled them?"**
- Nothing is preselected; the GM must pick one of:
  - the dead player's Hitmen of the current Rotation and the two before, each labelled with its Rotation number, read from the dead player's `recentHitmen` (which includes mid-Rotation inheritances);
  - "someone else": a search of the whole Roster on any part of the name, ignoring case, for paper-log entries older than that;
  - "no Kill": the death is recorded with nobody credited (for example a Night Guard death in a closed Zone).
- The pick is not checked against past Targets. The puller may be dead, waiting or Not in this Round; their Kill still counts in this Round (a Kill count is the number of the Round's death records crediting a player). A puller Not in this Round has no participant doc and so no `kills` field: count their Kills from the death records without making them a participant.

**Save**
- `recordDeath` with source `HQ`, the chosen puller or null, `at` = the time of entry, in the current Rotation. The ring is repaired as it stands at entry.
- Messages:
  - the dead player: the death message for the mode (from `recordDeath`);
  - the credited puller, alive or dead: `✅ HQ confirms it: Ben K is down. That's 3.` (their count after this Kill);
  - the dead player's current Hitman: the Inherited Target at once, only in a phase with Targets (In play); in Paused, Safe period and Wrap-up the ring changes and no Target is sent:
    `🎯 Your last Target is already down. New Target`
    `Dee M`
  - If the puller is also the current Hitman they get both messages, Kill recorded at HQ first (default, not in the spec; see Open questions).
- A second save on the same player (two HQs at once, or an HQ after a scan) is refused by first write wins and shows the existing record; the GM fixes a wrong first record with Change puller.

**Death list** (HQ desk)
- This Round's deaths, newest first. Each shows the dead player, the puller or "no Kill", the time, and the source: "scan", "HQ" or "arena".
- A dead player's row shows a scanned death's how and when, e.g. "scanned by Ana, 21:42", so a GM seeing them at the desk does nothing.
- The death list and the rows come from `/api/admin/state`.

**Outage use**: nothing extra to build. After an outage or a venue-link drop, GMs enter the paper log one death at a time with this screen; "someone else" covers older pullers; first write wins refuses a death already scanned.

## Not in scope

- The Change puller button on the death list, Revive and Returned: [Change puller, Revive, Returned and its undo](29-change-puller-revive-returned.md).
- Arena deaths in the Final arena: [Final arena: arena deaths and confirming the winner](38-final-arena.md).
- The player state column on the HQ desk: [Set up and start a Deathmatch Round: Rotation zero and first Targets](23-start-deathmatch-round.md).
- Battle Royale living count after a death: [Battle Royale Round: setup, NPCs, living count, last one standing](35-battle-royale-round.md).
- Remove: [Late joiners and Remove during a Round](32-late-joiners-and-remove.md).

## Spec sections

In [spec.md](../spec.md):
- Ring rules: HQ entry (engine side); First write wins; Repair at a death
- Admin panel: HQ desk: search and player rows; HQ entry; Several GMs at once; Control availability (HQ entry row)
- Death by scan: When a scan cannot happen
- Message catalogue: Round start and Targets (Kill recorded at HQ; Inherited Target); Delivery rules
- Pause and outages: Pulls during a service outage
- Operations on the night: Service outage procedure, step 7; Venue-link drop procedure, step 4

## Acceptance

- [x] Unit test: the puller choices list the dead player's Hitmen for the current Rotation and the two before, with Rotation labels, including one who inherited mid-Rotation; older entries are not listed.
- [x] Unit test: each refusal (already dead with the record shown, Returned and waiting, waiting not Returned, Not in this Round, no Round).
- [x] Unit test: Inherited Target is sent In play and not in Paused, Safe period or Wrap-up; the ring is repaired in all four.
- [x] Unit test: puller who is also the current Hitman gets two messages; "no Kill" sends no Kill message and credits nobody.
- [ ] Integration test (emulator): two GMs enter the same death at once → one death, one Kill; the second gets the refusal showing the first record.
- [ ] Manual, localhost, [test-checklist.md](../test-checklist.md) line 36: HQ entry with a recent Hitman as puller → Kill credited, puller gets "HQ confirms it", dead player gets the death message.
- [ ] Manual, line 37: HQ entry with "no Kill" → death recorded, nobody credited.
- [ ] Manual, line 40: two GMs (two browser windows) enter the same death at once → one death, one Kill.
- [ ] Manual: after a scan Kill, Enter death on the scanned player is refused and shows "scanned by …, HH:MM"; the death list shows both sources.

## Open questions

- **HQ entry on a waiting player who is not Returned** (spec Open questions, engine 9 and admin 17): build to this default: refused like Returned ("waiting, not in the ring yet"), since they are nobody's Target. A default the user may overturn.
- **Puller is also the current Hitman** (bot 12): build to this default: two messages (Kill recorded at HQ, then Inherited Target). A default the user may overturn.
- **HQ entry in the Final arena** (admin 10): build to the availability table: not offered.

## Comments

Built without the Firestore emulator (Java here is 1.8) and without Telegram. Pure command `enterDeath(game, { playerId, pullerId, at })` and `recentHitmenOf(game, playerId)` in `src/engine/hqEntry.ts`; message `killAtHq(dead, kills)` in `src/bot/messages.ts`; route `POST /api/admin/players/:id/death` with body `{ pullerId: string | null }` (400 for a missing pick; 409 `{ error, death? }` on refusal, `death` being the existing record when already dead). `/api/admin/state` now carries `deaths` (newest first, `{ playerId, name, puller: name | null, source, recordedAt }`, empty with no live Round) and, on alive rows, `hitmen: { id, name, rotation }[]`. Panel: Enter death on alive rows while HQ entry is offered, an inline "Who pulled them?" (recent Hitmen with Rotation, No Kill, someone-else search, nothing preselected), a dead row shows how and when ("scanned by Ana L, 21:42"), and a death list under the Roster.

Not verified:
- **Firestore code never run.** The emulator race test (two GMs enter the same death at once: one death, one Kill, the second refused with the first record) is in `src/store/rounds.test.ts` and skips without `FIRESTORE_EMULATOR_HOST`, so that box stays unticked. The same refusal path is covered against in-memory stand-ins (`hqEntry.test.ts`, `app.test.ts`).
- Manual lines 36, 37, 40 and the scan-then-HQ check not run (need Telegram and Firestore). The panel builds; not looked at in a browser. Times on the panel are the laptop's local HH:MM.

Decisions for later tickets:
- Refusal texts (defaults, not in the spec): `Not offered: the Round is <panel state>.`, `Already dead` (the panel appends the record: "Already dead: scanned by Ana L, 21:42."), `Returned and waiting at HQ: not in the ring yet.`, `Waiting, not in the ring yet.` (the waiting-not-Returned default), `Not in this Round.` (no participant, removed, or otherwise not In ring), `That puller is not on the Roster.` (the pick must be a Roster player or one of the listed recent Hitmen).
- Returned vs waiting is told apart by `participant.returnedAt` (added to `Participant` as `returnedAt?: number | null`); ticket 29 must set it on Returned and clear it (null) on undo.
- Messages, in order: death message, `✅ HQ confirms it: …` to the credited puller (if on the Roster), then the Inherited Target (In play only). A puller who is also the current Hitman gets both, Kill first (default).
- **Kill counts for a puller Not in this Round**: `killsOf(game, id)` in `src/engine/death.ts` is the participant's `kills`, or for a puller with no participant doc the count of death records crediting them. `recordDeath` no longer writes a participant doc for such a puller. `rankDeathmatch` now also ranks credited pullers with no participant doc, and Confirm's "Your count" uses `killsOf`. Change puller and Revive (29) must keep `participant.kills` in step as before; for a non-participant puller nothing needs adjusting, since their count is the death records. The TV board's Top Kills (`src/engine/board.ts`) still reads only participants, so such a puller is missing from the board (not changed here).

