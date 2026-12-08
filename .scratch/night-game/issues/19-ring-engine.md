# Ring engine: reshuffle, repair, assignment history (pure)

Type: task
Status: resolved

## Goal

A pure, unit-tested module `src/engine/ring.ts` that draws a ring, reshuffles it at a Rotation, repairs it when a player leaves, and tracks each player's recent Hitmen, with no Telegram, Firestore or clock imports.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). `src/engine/` holds pure rules only: randomness and the Rotation number are passed in.

**The ring**
- An ordered array of player ids. Each player's Target is the next id (cyclic); their Hitman is the previous one.
- Nobody is ever their own Target. A ring of one gives its member no Target and no Hitman. A ring of two makes the pair each other's Target and Hitman (the only case in which two players hunt each other).
- Provide lookups for a player's Target and Hitman in a ring, returning none in a ring of one or when the player is not in it.

**`reshuffle(players, previousTargets, rng)`**
- Returns a new, uniformly random cyclic order of the given players. No grade, Kill count or history bias.
- Constraint: choose uniformly among cyclic orders in which no player's new Target equals their previous Target. Players with no previous Target (just joined, or came from a ring of one) are unconstrained.
- If no such order exists (always with two players; possible with three), choose uniformly among the orders with the fewest players keeping their previous Target.
- Implementation the spec accepts for up to 50 players: draw random orders until one qualifies, with a fallback after a fixed number of draws. The fallback must still pick uniformly among the fewest-keeps orders; for two and three players, where no qualifying order may exist, enumerating every cyclic order does this exactly.
- The first draw at Start passes no previous Targets.

**`removeFromRing(ring, playerId)`**
- The player leaves the ring. Returns the new ring, the inheriting Hitman (the leaver's current Hitman) and the Target they inherit (the leaver's current Target).
- No inherited Target when the Hitman would become their own Target (the ring was two), and none when the ring is now one or empty.
- The ring is repaired as it stands. Who pulled, and when, is irrelevant here; callers handle Kill credit.
- A Hitman's own Hitman dying needs no special rule: when Hal (Hitman of Xan) leaves, Hal's Hitman inherits Xan and so becomes Xan's Hitman.

**Assignment history and recent Hitmen**
- A helper that, given the old ring, the new ring and the Rotation number, returns the new Hitman-to-Target assignments (who now hunts whom, for this Rotation).
- `updateRecentHitmen(entries, hitmanId, rotation, currentRotation)`: keeps `{hitmanId, rotation}` entries for the current Rotation and the two before, dropping older ones. Callers use it on every Hitman change: a tick, a repair at a death, a repair at a Remove. Mid-Rotation inheritances are entries too (an inheriting Hitman is added under the current Rotation). HQ entry lists these.

## Not in scope

- Persisting the ring or `recentHitmen`, and the transaction around a change: [Set up and start a Deathmatch Round: Rotation zero and first Targets](23-start-deathmatch-round.md).
- Running a reshuffle at a tick: [Rotation driver: ticks every five minutes with new Targets](24-rotation-driver.md).
- Kill credit, death records and the messages after a repair: [Death by scan: checks, Kill, ring repair, refusals on both phones](27-scan-kill.md).
- Whether a Target is sent after a change depends on the phase; callers decide (phases are in [Rotation clock, phase transitions and control availability (pure)](20-round-clock-and-phase-rules.md)).

## Spec sections

In [spec.md](../spec.md):
- Domain model: Ring, Target and Hitman; Rotation
- Ring rules: Reshuffle at a Rotation; Repair at a death; Thin ring in Deathmatch
- Architecture: Proposed data model (`ring` on `rounds`, `recentHitmen` on participants)

## Acceptance

All vitest unit tests with a seeded `rng`:

- [x] For ring sizes 1 to 50, no player is ever their own Target after `reshuffle`.
- [x] Two players: the result is the pair hunting each other (both keep their previous Target, which is the fewest possible).
- [x] Three players: when the previous Targets came from the same three-cycle, every draw is the reverse cycle (nobody keeps); when no order avoids every keep, the result has the fewest keeps and over many seeded draws each fewest-keeps order appears.
- [x] For sizes 4 to 50 with previous Targets set, no player keeps their previous Target over many seeded draws.
- [x] Players with no previous Target are placed freely.
- [x] `removeFromRing` for sizes 1 (empty result, no inheritance), 2 (no inherited Target), 3 and n (Hitman inherits Target).
- [x] The Hal/Xan case: removing Hal makes Hal's Hitman Xan's Hitman.
- [x] The spec's worked case at ring level: after the 5:00 Rotation Ben's Hitman is Cal and Target is Dee; removing Ben gives Cal the Target Dee (Ana is not involved in the ring change).
- [x] `updateRecentHitmen` keeps entries for the current Rotation and the two before, drops older ones, and records a mid-Rotation inheritance under the current Rotation.

No [test-checklist.md](../test-checklist.md) lines belong to this ticket directly; it feeds checklist line 27 onwards.

## Comments

Done in `src/engine/ring.ts` with `src/engine/ring.test.ts` (18 tests, all passing). Every acceptance line is covered by a seeded test.

Not verified:
- Uniformity is tested only as "every fewest-keeps order appears" (three players). There is no statistical test of the distribution for larger rings. It relies on Fisher-Yates plus rejection, which is uniform by construction.
- For 4 or more players, `reshuffle` throws after 10,000 draws instead of falling back. When previous Targets come from one ring, a zero-keep order always exists (each player rules out one successor and one predecessor), so the throw cannot be reached. It is reachable only if a caller passes previous Targets where several players name the same Target.

Decisions:
- `previousTargets` is a `Record<playerId, targetId>`. A missing key means the player has no constraint.
- `newAssignments(oldRing, newRing, rotation)` returns the pairs in `newRing` that are not in `oldRing`. At a tick, callers pass `[]` as `oldRing`, so kept pairs (two or three players) are still recorded under the new Rotation.
- `updateRecentHitmen` skips an exact duplicate `{hitmanId, rotation}`.
