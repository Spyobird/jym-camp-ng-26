# Death by scan: checks, Kill, ring repair, refusals on both phones

Type: task
Status: resolved
Blocked by: 26

## Goal

A Hitman scans their Target's code and taps Start: the Kill is recorded, the ring repaired and both phones told. Every invalid scan is refused on both phones with the reason and records nothing. This ticket also builds the shared death-recording core that HQ entry, Remove and arena deaths reuse.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md).

**Conventions this ticket relies on**
- Pure rules go in `src/engine/` (no Telegram, Firestore or clock imports; time is passed in). Ring repair uses `removeFromRing` and the recent-Hitmen helper from [Ring engine: reshuffle, repair, assignment history (pure)](19-ring-engine.md).
- Every state-changing action goes through `runCommand` in `src/store/` (from [Set up and start a Deathmatch Round: Rotation zero and first Targets](23-start-deathmatch-round.md)): one Firestore transaction that reads the Round, its participants and whatever else the command needs, calls a pure engine function, and gets back either a refusal or writes plus outbound messages; it commits the writes, then hands the messages to the send queue. This is how first write wins holds.
- Message text lives in `src/bot/messages.ts` as functions returning the exact text, stand-ins filled from live data (`Ben K` the scanned or dead player, `Dee M` a Target).
- A participant is In ring exactly when their id is in `round.ring`. Participant `state` is `alive`, `dead`, `waiting` or `removed`. `participant.kills` is updated in the same transaction as every death record created. `participant.recentHitmen` is updated through the ring engine helper on every Hitman change.
- Delivery: no Target is sent in Paused, Safe period, Final arena or Wrap-up. A Target's name is never on line 1. A death never names the killer. Every Kill message carries the running count.

**Shared core: `recordDeath(state, {playerId, pullerId | null, source, at})`** in `src/engine/`, pure:
- First write wins: refused if the player is already dead, returning their existing current death record (so the caller can show it).
- Creates the death record: `playerId`, `pullerId` (null for no Kill), `source` (`scan`, `HQ` or `arena`), `recordedAt` = `at`, `rotation` = `round.currentRotation`.
- Kill credit: if there is a puller, their `kills` goes up by one; returns the puller's new count.
- The player's participant `state` becomes `dead`.
- Ring repair as the ring stands now, whoever pulled and however long ago: the dead player leaves the ring; their current Hitman inherits their current Target. If the ring was two, the remaining player would become their own Target, so they get no Target; if the dead player was alone in the ring, nobody inherits. Update `recentHitmen` of the inherited Target with the inheriting Hitman for the current Rotation.
- Outbound messages:
  - Death message for the mode, to the dead player. Deathmatch:
    `💀 You're down.`
    `Report to HQ now. Hands off every sash until you're back.`
    Battle Royale (NPC):
    `💀 You're down.`
    `Report to HQ. You're an NPC for the rest of this Round: sash stays on, and you can't kill or be killed.`
    The same text for every route (scan, HQ entry with or without a puller, arena).
  - Inherited Target to the dead player's current Hitman, only when the phase has Targets, only when they inherited a Target, and not when they are the scanner of this scan (the scanner gets the combined Kill message instead):
    `🎯 Your last Target is already down. New Target`
    `Dee M`
- The caller adds its own Kill message for the puller.

**`/start <token>` handler** (any `/start` with a payload, from anyone, on the Roster or not). `tapAt` is the message's `date` field (Unix seconds, the time of the tap); `now` is the service's clock when the update is handled. Check in this order and stop at the first refusal. A refusal records nothing and leaves the code as it was:
1. Token unknown (never minted, or garbage) → "Code expired or used", Hitman line only (there is no owner to tell).
2. `now - tapAt > 30 seconds` → "Scan arrived late".
3. Code `used` or `cancelled`, or `tapAt > mintedAt + 2 minutes` (a tap at exactly `mintedAt + 2 minutes` is in time), or `code.round` is not the current Round (or there is no current Round) → "Code expired or used".
4. Round not in play: no Round, Paused, Safe period, Final arena, Wrap-up, Ended → "Safe period, Pause or Wrap-up".
5. Scanner is not `code.hitman` (including a code with no Hitman), or scanner is `code.owner`, or the owner is no longer alive in this Round (dead, NPC, removed) → "Not your Target".
6. Scanner is dead or an NPC in this Round → "You are dead".
7. Accept.

Checks 3 to 7 read the code, Round and participants inside the same `runCommand` transaction as the accept, so a scan and an HQ entry of the same player at the same moment record one death and at most one Kill. A later scan of a player already dead fails check 5.

**Accept**, in one transaction: `recordDeath` with source `scan`, puller = scanner, `at` = `tapAt`; mark the code `used`. Then:
- Scanner is still the owner's current Hitman (the usual case): scanner gets
  `✅ Ben K is down. That's 3.`
  `🎯 New Target`
  `Dee M`
  where `Dee M` is the Target they inherited. If they inherited none (the ring was two), they get the first line only.
- A Rotation passed since mint and the scanner is the mint-time Hitman but not the current one: scanner gets `✅ Ben K is down. That's 3.` only and keeps their own current Target; the owner's current Hitman gets the Inherited Target from `recordDeath`.
- The owner gets the death message for the mode.
- A scanned death is complete: nothing is pending at HQ.

**Refusals, both phones**, verbatim (`Ben K` = the code owner):

| Refusal | To the scanner | To the code's owner |
| --- | --- | --- |
| Not your Target | `❌ No Kill. Ben K is not your Target. Leave them be.` | `❌ That scan didn't count. You're still alive. Move.` |
| Code expired or used | `❌ That code is dead. Have them show a fresh one.` | `❌ Your code burned out. Tap Show my code again.` with the inline `[Show my code]` button |
| Safe period, Pause or Wrap-up | `❌ No Kill. Nobody is fair game right now.` | `❌ That scan didn't count. If your sash was pulled before the stop, report to HQ.` |
| Scan arrived late | `❌ That scan reached me too late. Take Ben K to HQ to make it count.` | `❌ A scan of your code came in too late. If your sash was pulled, report to HQ.` |
| You are dead | `❌ No Kill. You're down yourself. If you pulled first, take it up with HQ.` | `❌ That scan didn't count. If your sash was pulled, report to HQ.` |

- If the scanner is the owner, both lines go to that one chat.
- Never tell the owner their Hitman's name, nor the scanner any Target other than the scanned player.
- Only a recorded Kill uses up a code. A replay after a Kill gets "Code expired or used".
- Old updates re-delivered after an outage are covered by check 2.

## Not in scope

- The HQ entry screen and the "Kill recorded at HQ" message: [HQ entry, death list and first write wins](28-hq-entry.md).
- Final arena refusal wording and arena deaths: [Final arena: arena deaths and confirming the winner](38-final-arena.md).
- Battle Royale living count after a death: [Battle Royale Round: setup, NPCs, living count, last one standing](35-battle-royale-round.md).
- Minting codes: [Show my code: mint a one-use QR code](26-show-my-code.md).
- The Mini App scanner: [Mini App scanner fallback (only if the Android scan fails)](34-mini-app-scanner.md).
- The board's Kill counts: [TV board: timer, top Kills, Deathmatch states, connection loss](25-tv-board.md).

## Spec sections

In [spec.md](../spec.md):
- Death by scan: Overview; Step 3; Step 4: the checks, in order; Step 5: accepting the scan; Same death twice
- Token and code rules: Lifetime; Who it is good for; What uses it up; The 30-second scan-age rule; Refusal table, both phones
- Ring rules: Repair at a death; Scan Kill (engine conditions); First write wins
- Domain model: Death and Kill; Ring, Target and Hitman
- Message catalogue: Voice rules; Delivery rules; Round start and Targets (Kill by scan, both forms; Inherited Target); Codes, deaths and corrections (Death, Deathmatch; Death, Battle Royale); Scan refusals
- Telegram platform constraints: `date` field; Queued updates; sender's user ID
- Deathmatch rules: Death

## Acceptance

- [x] Unit tests (pure) for `recordDeath`: credit and new count; no-Kill death; refused on an already dead player with the existing record returned; ring repair for rings of 3+, 2 and 1; the spec's worked case (Ana pulls Ben, the Rotation gives Ben Hitman Cal and Target Dee, Ben recorded with Ana as puller → Ana gets the Kill, Cal inherits Dee); Inherited Target only in a phase with Targets; death message by mode.
- [x] Unit tests for each refusal branch, and the order: a late scan of a used code gets "Scan arrived late"; an expired code scanned in a Pause gets "Code expired or used"; a wrong scanner in a Pause gets "Safe period, Pause or Wrap-up"; a dead scanner who is not the mint-time Hitman gets "Not your Target".
- [x] Unit test: unknown token sends the scanner line only; own code sends both lines to one chat.
- [x] Unit test: a replay after a Kill gets "Code expired or used".
- [x] Unit test: mint-time Hitman scanning after a Rotation gets the Kill line only; the owner's current Hitman gets the Inherited Target.
- [ ] Integration test (emulator): a scan and an HQ-style `recordDeath` on the same player at once record one death and one Kill.
- [ ] Manual, localhost, three accounts, [test-checklist.md](../test-checklist.md) line 29 (bot half): A's Target shows their code, A scans and taps Start → A gets the Kill with the right count and a new Target; the Target gets the death message.
- [ ] Manual, line 30: A scans the same code again → refused as "Code expired or used" on both phones.
- [ ] Manual, line 31: someone who is not the Hitman scans a code → refused, both phones told why.
- [ ] Manual, line 32: mint a code, wait over 2 minutes, scan → refused.
- [ ] Manual, line 33 (needs the Rotation driver from [Rotation driver: ticks every five minutes with new Targets](24-rotation-driver.md)): mint, wait for a Rotation, the mint-time Hitman scans within two minutes → accepted, and the dead player's current Hitman gets the Inherited Target.
- [ ] Manual, line 34: a dead player scans their Target's code → refused.

## Open questions

- **Order of scan checks** (spec Open questions, bot 1): build to the spec's proposed order above. A default the user may overturn.
- **Expiry timestamp** (bot 2): build to the proposal: the 2-minute lifetime is judged at the tap (`date` field). A default the user may overturn.
- **Owner told "still alive" on a post-Rotation code** (bot 5): build to the settled wording (`❌ That scan didn't count. You're still alive. Move.`). A default the user may overturn.
- **Ring of one** (bot 16): build to this default: no Target is sent; the scanner gets the Kill line only. A default the user may overturn.

## Comments

Built without the Firestore emulator (Java here is 1.8) and without Telegram. Shared core `recordDeath(game, { playerId, pullerId, source, at })` in `src/engine/death.ts`; the scan checks and accept `scan(game, { scannerId, scannerChatId, tapAt, now })` in `src/engine/scan.ts`; the `/start <token>` handler in `src/bot/bot.ts`; message texts `inheritedTarget`, `killByScan`, `death(mode)` and `scanRefused` in `src/bot/messages.ts`.

Not verified:
- **Firestore code never run**: the new reads and writes in `runCommand` (`src/store/rounds.ts`): `codes/{token}` and the Round's `deaths` read in the transaction, death records written, a used code written without cancelling anything. The emulator race test (scan and HQ-style `recordDeath` at once: one death, one Kill) is written in `src/store/rounds.test.ts` and skips without `FIRESTORE_EMULATOR_HOST`, so that box stays unticked. First write wins rests on the transaction reading the owner's participant and the code before writing.
- **Manual lines 29 to 34 not run** (they need real Telegram accounts and phones).

Decisions for later tickets:
- `recordDeath` returns `{ refusal: 'Already dead', existing?: Death }` (the player's latest death record) or a normal Outcome plus `kills` (the puller's new count), `hitmanId` and `inheritedTargetId`. Strip those three before returning it from a command (runCommand ignores them anyway). It sends the death message for the mode and, in Playing only, the Inherited Target to the dead player's Hitman, except when `source` is `scan` and that Hitman is the puller. The caller adds its own Kill message (HQ entry: "Kill recorded at HQ", ticket 28). It does not check Waiting/Returned or removed players: HQ entry (28) does its own refusals first.
- Death records: `rounds/{roundId}/deaths/{playerId}-{recordedAt}` = `Death` `{ playerId, pullerId | null, source: 'scan' | 'HQ' | 'arena', recordedAt, rotation }` (type in `src/engine/round.ts`). `Game.deaths` holds them by id; `Outcome.deaths` writes them (plain `set`). Revive (29) can delete by id once the store supports deletes.
- Kill counts: `participant.kills` is bumped in the death's transaction; Change puller and Revive (29) must adjust it the same way.
- `runCommand(command, codeToken?)`: with a token it also reads `codes/{token}` into `game.code` (only for a token matching `[A-Za-z0-9_-]{1,64}`, since anyone can type a payload). `Code.state` now includes `used`; only a new `live` code cancels the owner's earlier live codes.
- A refusal Outcome may now carry `messages`; `runCommand` sends them (scan refusals reach both phones through the queue). The scan handler sends no direct reply.
- `Outbound.showMyCode`: the queue adds the inline `[Show my code]` button. `showMyCodeButton` moved to `src/bot/sendQueue.ts`.
- `tapAt` is the message `date` in ms (`date * 1000`); `now` is taken when the handler runs. A scan with no current Round gets "Code expired or used" with an empty `roundId` on its messages.
- A code owner no longer on the Roster (removed) is named "That player" in the scanner's line and is not told (`shortcut:` comment in `scan.ts`); Remove (32) may want to cancel their live codes.
- `src/store/live.ts`: `LiveState.deaths` is now typed `Record<string, Death>` (was `DocumentData`), to match `Game.deaths`.

