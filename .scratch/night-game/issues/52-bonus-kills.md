# Bonus Kills: GMs award Kills for side quests

Type: task
Status: resolved

## Goal

A GM awards a player Kills from the admin panel, for example once a GM on the ground has seen them do a side quest. The award counts as Kills everywhere Kills count. See [ADR 0006](../../../docs/adr/0006-bonus-kills-are-kills.md).

## Decisions (user, 2026-12-26)

1. **Points are Kills for now.** A Bonus Kill adds to the player's Kill count in the running Round: TV board, result, the bot's running count and the Top ring split.
2. **Manual**: a GM taps the player on the panel. No quest codes.
3. **Only while a Round is running**, in every phase before Confirm result, in both modes. In Battle Royale it never decides the winner.
4. **Any player in this Round**, in any state but removed: alive, dead, an NPC, or waiting.
5. **A whole number from −10 to 10, not 0.** A minus amount takes back a mistake, and is refused if it would go below the player's Kills from death records.
6. **The player is told**, with their running count.
7. **One merged count for players; the bonus part shown to GMs** on the player's row ("5 Kills, 2 bonus").
8. **One player per award.**

## Scope

Vocabulary in [GLOSSARY.md](../../../GLOSSARY.md) (Kill, Bonus Kill). Rules in [spec.md](../spec.md): Domain model, Death and Kill; Admin panel, Bonus Kill and HQ desk; Message catalogue, Broadcasts and Bonus Kills; the Bonus Kill row of Control availability; the `kills` row of the data model. Never call the real Telegram API. Nothing is deployed by an agent.

- **No new store field.** The command writes `participants[id].kills = killsOf(game, id) + amount`, the same running count Change puller writes in `src/engine/corrections.ts`. The death Kills are `Object.values(game.deaths ?? {}).filter((d) => d.pullerId === id).length`; the bonus part is the count minus that.
- Checked 2026-12-26: no writer recounts `kills` from the death records. Scan and HQ entry add 1 (`death.ts`), Change puller and Revive move it by 1 (`corrections.ts`), and a late joiner's `kills: 0` sits before the existing participant's fields (`roster.ts`). Only a new Round starts at 0. A future writer that recounts would wipe the Bonus Kills.
- **Engine**: `bonusKill(game, playerId, amount)` beside Change puller in `src/engine/corrections.ts`, returning an `Outcome` with the participant write and the player's message, no ring change and no Target. Add `'Bonus Kill': [RUNNING, false]` to `src/engine/controls.ts` and check it with `notOffered`. Refusals, with the reason: no Round running; not in this Round; removed; the amount not a whole number from −10 to 10 or 0; a take-back below the death Kills ("Only 2 Bonus Kills to take back.").
- **Messages** in `src/bot/messages.ts`: `bonusKillGiven(amount, kills)` and `bonusKillTakenBack(amount, kills)`, worded as the spec's catalogue.
- **Route**: `POST /api/admin/players/:id/bonus-kill` with `{ amount }`. A non-integer is a 400; a refusal is a 409, as the other player routes do.
- **Panel**: on each row of a player in this Round in `web/admin.tsx`, an amount box and Save, and the Kill count with the bonus part ("5 Kills, 2 bonus"). The admin state route gives the panel what it needs for that.

## Not in scope

- A record or log of each award, a note on it, or who gave it.
- Awards to several players at once, or quest QR codes for automatic awards.
- Points across the night, or any score apart from Kills.
- A separate "bonus" mark on the TV board, the result or the bot.

## Acceptance

- [x] Engine test: +2 to an alive player raises their Kill count by 2, writes no death and no ring, and messages them with the new count.
- [x] Engine test: a dead player, an NPC and a waiting player can be awarded; a removed player, a Roster player not in this Round, and no Round running are refused.
- [x] Engine test: 0, 11, −11 and 1.5 are refused.
- [x] Engine test: a player with 3 death Kills and 2 bonus can take back 2 but not 3.
- [x] Engine test: Bonus Kills survive a later Change puller and a Revive on a death they pulled (the count moves by one only).
- [x] Engine test: Bonus Kills count in the board's Top Kills, the Deathmatch result, and the Top ring split at the next Rotation.
- [x] Engine test: an award in a Battle Royale Safe period changes the count and not the winner.
- [x] Route test: a non-integer `amount` is a 400; a refusal is a 409.
- [x] CHANGELOG line under Unreleased, Added.
- [x] Test checklist: award and take back on the panel, the player's message on a real phone, the board's count.
- [x] Existing tests still pass.

## Comments

- 2026-12-26, built:
  - `src/engine/corrections.ts`: `bonusKill(game, playerId, amount)` beside Change puller. Checks `notOffered(game, 'Bonus Kill')`, then the player (refused if not in this Round or removed, with `stateOf`), then the amount (a whole number from −10 to 10, not 0), then the take-back floor ("Only 2 Bonus Kills to take back."). Writes `participants[id].kills` only and messages the player; no death, ring or Target.
  - `src/engine/death.ts`: `deathKillsOf` (the death records crediting a player), now also the fallback inside `killsOf`. The bonus part is `kills - deathKillsOf`.
  - `src/engine/controls.ts`: `'Bonus Kill': [RUNNING, false]`; the controls table test expects it in every running phase of both modes.
  - `src/bot/messages.ts`: `bonusKillGiven(amount, kills)` and `bonusKillTakenBack(amount, kills)`, worded as the catalogue; the take-back gets the amount as a positive number.
  - `src/web/app.ts`: `POST /api/admin/players/:id/bonus-kill` with `{ amount }`: a non-integer is a 400 ("Type a whole number."), a refusal a 409. The admin state route adds `kills` and `bonus` to each row of a player in this Round.
  - `web/admin.tsx`: on each such row while Bonus Kill is offered, an amount box (−10 to 10) and Save; the State cell shows "· 5 Kills, 2 bonus" (the bonus part only when there is one). A success shows a notice; a refusal shows its reason.
  - Tests: `src/engine/bonusKill.test.ts` covers every engine box (the Top ring case fixes two players at 1 Kill so the split is decided by the Bonus Kills, not the shuffle); `src/web/app.test.ts` has the route test and the row's `kills`/`bonus`.
  - Docs: CHANGELOG (Unreleased, Added); test checklist section 3 has the award, the take-back, the phone message and the board's count.
  - Left for a human: the checklist item on a real phone and the TV board; ADR 0006 is still `proposed` until the user confirms it.
- 2026-12-26, review fixes: `src/web/app.ts` clamps the admin row's `bonus` at 0 (participants and deaths come from separate listeners). `web/admin.tsx` gives the amount box a `title` with the range. `src/engine/bonusKill.test.ts` "survive" test adds an HQ death after the award (count +1, bonus unchanged). `src/web/app.test.ts` also checks a dead participant's row (`kills` 0, `bonus` 0) and a Roster player Not in this Round (no `kills`, so no Save box).
