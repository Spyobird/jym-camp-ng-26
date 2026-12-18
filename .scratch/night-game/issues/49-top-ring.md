# Top ring: the top players by Kills hunt each other (Deathmatch)

Type: task
Status: resolved

## Goal

In a Deathmatch Round, the players with the most Kills form their own loop of Targets, the Top ring, so the leaders hunt each other. Everyone else forms a second loop. This breaks the "Targets form one ring" rule of [ADR 0002](../../../docs/adr/0002-ring-repaired-at-the-hitmans-scan.md) for Deathmatch only. Battle Royale is unchanged.

## Decisions (user, 2026-12-18)

1. **Deathmatch only.** Battle Royale keeps one ring.
2. **Picked at each Rotation**, from the players in the ring at that tick (Waiting players who join at the tick included). This covers Rotation 0 at Round start and the fresh Rotation on Resume.
3. **Ties at the cut-off are drawn at random**, fresh each Rotation. At Rotation 0 everyone has zero Kills, so the Top ring is a random draw.
4. **Split threshold**: the split happens only when the ring holds at least the threshold; below it there is one loop, as today.
5. **Between Rotations each loop repairs itself** as today: a Hitman inherits their dead Target's Target within the same loop. Loops never merge mid-Rotation. A player left alone in a loop has no Target until the next Rotation (accepted).
6. **The bot says nothing** about which loop a player is in. No new message, no wording change; the TV board is unchanged.
7. **Two Deathmatch start settings**, beside the time limit on the admin panel, remembered in `lastSettings` like the time limit:
   - Top ring size: default 10. 0 switches the Top ring off. 1 is refused. Otherwise a whole number of 2 or more.
   - Split threshold: default 20. Refused when below size + 2 (the rest loop always has at least two players). Ignored when the size is 0.
8. **Fixed for the Round**: no control changes either setting mid-Round.

## Scope

Vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). Never call the real Telegram API. Nothing is deployed by an agent.

### Data (`src/engine/round.ts`)

- Deathmatch settings become `{ timeLimitMinutes; topRingSize?; topRingSplitAt? }`, in `Round['settings']` and `Config['lastSettings']`. Missing values mean off, so stored Rounds and existing engine tests behave as before.
- Suggested shape, not required: keep `round.ring` as one flat array with the Top ring first, and add `round.topCount?: number` (how many leading ids are the Top ring; 0 or missing: one loop). Every `round.ring.includes(...)` membership check then stays as it is.

### Ring (`src/engine/ring.ts`)

- A helper that returns the loop a player is in, for example `loopOf(round, id)`.
- The Rotation's draw: when the size is above 0 and the ring holds at least the threshold, shuffle, sort by Kills (stable, so the shuffle breaks ties), take the first `size` as the Top ring, and `reshuffle` each loop on its own with the existing zero-keep rule (`previousTargets` come from whichever loop each player was in before). Otherwise one `reshuffle`, as today.

### Callers that read a Target or a Hitman

Each must look inside the player's own loop:

- `rotationStep` and `startRound` (`src/engine/round.ts`): the draw, the previous Targets, and the new assignments per loop. `freshRotation` in `src/engine/pause.ts` goes through `rotationStep`.
- `repairRing` (`src/engine/death.ts`): remove within the player's loop; return what `recordDeath` and `removePlayer` (`src/engine/roster.ts`) need to write the ring (and `topCount`, lowered by one when a Top ring player leaves). A player not in the ring must not change `topCount`.
- `resendTargets` (`src/engine/resend.ts`) and `showMyCode` (`src/engine/code.ts`, the mint-time Hitman).
- Check `src/engine/scan.ts`, `src/engine/hqEntry.ts` and `src/web/app.ts` for any other Target or Hitman lookup.

### Settings (`src/engine/round.ts`, `src/web/app.ts`, `web/admin.tsx`)

- `startDeathmatch` validates the two settings (decision 7) with a refusal in the existing style.
- `POST /api/admin/start-round` passes them through, defaulting to 10 and 20 when the body omits them.
- The Start form gains two number inputs beside the time limit, defaulting to `lastSettings` or 10 and 20, with a short hint that 0 is off.

### Docs

- ADR 0005 in `docs/adr/`, amending ADR 0002: Deathmatch Targets form two loops when the Top ring is on, and why (even matches at the top). Record the accepted costs: being just outside the Top ring is easier than being just inside it, and a player alone in a loop waits for the next Rotation.
- GLOSSARY term **Top ring**: the loop of the players with the most Kills in a Deathmatch Round, re-picked at every Rotation.
- Update "Ring, Target and Hitman", "Setup and Start" and "Start Round" in [spec.md](../spec.md) to match.

## Not in scope

- Any message, board or panel display of who is in the Top ring.
- A Top ring in Battle Royale.
- Changing either setting mid-Round, or merging the loops between Rotations.

## Acceptance

- [x] Ring test: with 25 players, size 10 and threshold 20, the ten highest by Kills are one closed loop and the other fifteen another; nobody keeps their previous Target.
- [x] Ring test: with a tie across the cut-off, every clear leader is in the Top ring and the remaining places are filled only from the tied players; two different rng seeds pick different ones.
- [x] Ring test: below the threshold, or with size 0, the draw is one loop.
- [x] Engine test: Round start with all-zero Kills and the Top ring on gives two loops, and every player a Target.
- [x] Engine test: a death in the Top ring gives the Hitman the next Target within the Top ring; a death in the rest loop never hands over a Top ring player; a Remove behaves the same.
- [x] Engine test: a Top ring reduced to one player leaves them with no Target and no message, and the next Rotation gives them one.
- [x] Engine test: a respawned player joins at the next Rotation in the loop their Kills earn.
- [x] Engine test: `showMyCode` records the Hitman from the player's own loop, and `resendTargets` sends the Target from it.
- [x] Engine test: Resume re-picks the Top ring.
- [x] Engine test: Start refuses size 1, a fraction, a negative, and a threshold below size + 2; size 0 with any threshold starts with one loop.
- [x] A Battle Royale Round is unchanged.
- [x] App test: start-round stores both settings in the Round and in `lastSettings`, and defaults them to 10 and 20.
- [x] ADR 0005, the GLOSSARY term and the spec are written.
- [x] Existing tests still pass.

## Comments

- 2026-12-18, built:
  - Data: `DeathmatchSettings = { timeLimitMinutes; topRingSize?; topRingSplitAt? }` in `Round['settings']` and `lastSettings`; `round.topCount?` counts the leading ids of the flat `round.ring` that are the Top ring. Missing settings or `topCount` mean one loop, so stored Rounds behave as before. `topCount` is written only when the Round's Top ring size is above 0 (0 when a draw is below the threshold), never `undefined`.
  - `src/engine/ring.ts`: `loopOf(round, id)` and `drawRing(players, kills, settings, previousTargets, rng)` (shuffle, stable sort by Kills, first `size` reshuffled as the Top ring, the rest reshuffled on its own, both with the zero-keep rule). `startRound` and `rotationStep` draw with it and make assignments loop by loop; previous Targets come from each player's old loop. Resume goes through `rotationStep`. Waiting players are appended to the rest loop until the draw.
  - `repairRing` removes within the player's loop and now returns `round` (the ring write, with `topCount` lowered by one when a Top ring player leaves) instead of `ring`; `recordDeath` and `removePlayer` write it. `resendTargets` and `showMyCode` read the player's own loop. `scan.ts` and `hqEntry.ts` need no change (the scan checks the mint-time Hitman; HQ entry checks only membership).
  - `startDeathmatch` refuses a size of 1, a fraction or a negative, and a threshold below size + 2 when the size is above 0. `POST /api/admin/start-round` defaults the body's missing `topRingSize` and `topRingSplitAt` to 10 and 20. The Start form has two number inputs after the time limit, prefilled from `lastSettings` or 10 and 20.
  - Tests: `src/engine/ring.test.ts` (draw and `loopOf`), `src/engine/topRing.test.ts` (engine acceptance items), `src/web/app.test.ts` (settings stored and defaulted). Docs: ADR 0005, GLOSSARY "Top ring", spec (Round settings table, Ring Target and Hitman, Setup and Start, Ring rules incl. a new "Top ring (Deathmatch)" subsection, Round setup, Start Round, Deathmatch rules).
  - Left for a human: the admin form was type-checked but not looked at in a browser; ADR 0005 is `proposed` until the user confirms it. The split threshold is still stored (and remembered) when the size is 0, so the form keeps it.
