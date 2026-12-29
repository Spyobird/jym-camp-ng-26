# Portal players in the engine, store and message delivery

Type: task
Status: resolved

## Goal

The engine and the stores accept a Portal player: a player whose ID is `web-<entryId>` and whose `chatId` is `null`. Every command treats them as any other player. Their messages go to a new `portalMessages` collection, never to the Telegram send queue. Nobody can join on the Portal yet ([ticket 02](02-personal-link-and-joining.md)), and nothing changes for a Telegram player.

## Scope

Rules in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md); the reasoning in [ADR 0007](../../../docs/adr/0007-portal-players-share-the-ring.md).

**Agents never call the real Telegram API, touch the deployed database or deploy.** Test with a stubbed `Api`, as `src/bot/sendQueue.test.ts` does. Emulator tests use `it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)`, as `src/store/players.test.ts` does; CI runs them.

**Types.** These become `number | null`, null marking a Portal player:

- `Player.chatId` and `Account.chatId` in `src/store/players.ts`. Update the comments that say the ID is always a Telegram user's, there and on `Entry.claimedBy` in `src/store/namelist.ts`.
- `Outbound.chatId` in `src/bot/sendQueue.ts`.
- `Game.roster[].chatId` in `src/engine/round.ts`.
- `scannerChatId` of `scan` in `src/engine/scan.ts` (type only).

**Telegram queue** (`src/bot/sendQueue.ts`): it only ever takes messages with a chat. Add `export type TelegramMessage = Outbound & { chatId: number }` and use it for `Item`, `createSendQueue`'s `send` and the two message objects `deliver` rebuilds, so the compiler refuses a null. No runtime change to the queue. In `src/bot/sendQueue.test.ts`, the helper `targetFor1` is annotated `Outbound` and needs the new type.

**Re-send** (`src/engine/resend.ts`): `resendTargets` skips a player whose `chatId` is null and returns `TelegramMessage[]`. Without this they would be owed a Target for ever, since only a Telegram delivery calls `recordTargetSent`. The value `repairRing` writes to `targetSentRotation` for a Hitman who inherits stays as it is.

**Remove** (`src/engine/roster.ts`): `removePlayer` leaves out the Removed or Ask again message when the player's `chatId` is null. The ring repair, its inherited Target message and the writes are unchanged. (Clearing `portalKey` is ticket 02.)

**Portal store** (new `src/store/portalMessages.ts`):

- `portalMessages/{playerId}` is `{ messages: PortalMessage[] }`, with `export type PortalMessage = { at: number; text: string }`.
- `portalMessageStore(db)` returns `{ send(messages: Outbound[]): Promise<void> }`:
  - `at` is `Date.now()` taken when `send` is called, before anything is awaited, and is the same for the whole call.
  - A message with a `qr` is skipped.
  - Messages are grouped by `playerId`. All players are written in parallel, one transaction each, which reads the document and writes the new list.
  - A failed write is caught and logged with `console.error` for that player alone. `send` never rejects, and there is no retry of our own.
- The list rule is a pure exported function, `addMessages(stored, added)`: append in order, sort by `at` with a stable sort (one call's messages share an `at` and must keep their order), keep the last 20.
- `splitSend(telegram, portal)`, exported, returns the callback `(messages: Outbound[]) => void`: messages with a `chatId` go to `telegram`, in order and unchanged; those with `chatId: null` go to `portal`. It waits for neither.

**Wiring** (`src/main.ts`): the callback given to `roundStore` becomes `splitSend((m) => queue.send(m), portalMessages.send)`. This is the only call of `splitSend`, and nothing else splits messages. Keep the lambda around `queue`, which is declared later. `queue.resend` needs nothing, given `resendTargets` above.

**Live cache** (`src/store/live.ts`):

- `LiveState` gains `portalMessages: Record<string, { messages: PortalMessage[] }>`, `{}` until loaded, filled by a listener on the collection (`byId`, `console.error` on failure). `ready` does not wait for it.
- No command reads the collection: do not add it to `read` in `src/store/rounds.ts`.
- The cache stand-in in `src/web/app.test.ts` needs the new field to compile.

**Checked, no change needed**: these only copy a `chatId`, so null passes through. `src/engine/code.ts`, `corrections.ts`, `death.ts`, `hqEntry.ts`, `wrapUp.ts`, `round.ts` (`toEach`, `startRound`, `rotationStep`), and the Roster built in `src/store/rounds.ts` and `src/store/live.ts`. `src/bot/bot.ts` and `scripts/burst.ts` always have a real chat.

## Not in scope

- `portalKey`, the personal link, any `/api/play/*` route, the page: ticket 02.
- Showing the messages: [ticket 03](03-game-screen.md).
- Links in codes, and carrying a `qr` to a Portal player: [ticket 04](04-show-my-code-and-links.md).
- Changing the send queue's rate, retries or drop rules.
- Clearing a player's stored messages on Remove: the next join replaces them ([ticket 02](02-personal-link-and-joining.md)).

## Spec sections

In [spec.md](../spec.md): Identity and data; Messages; Testing (first case).

## Acceptance

- [x] Split test: with stand-ins, an outcome holding messages for a Telegram and a Portal player gives the Telegram side exactly its own messages, in order and unchanged, and the Portal side only those with `chatId: null`.
- [x] Queue test: a mixed outcome sent through `splitSend` into a real `createSendQueue` with a stubbed `Api` makes no API call for the Portal player. A Portal `send` that never settles does not hold up the Telegram sends.
- [x] `addMessages` test: order within one call kept; a later-arriving message with an earlier `at` is put in its place; the 21st message drops the oldest.
- [x] `resendTargets` test: a ring player with `chatId: null` who is owed a Target is not returned, while the Telegram players owed one still are.
- [x] `removePlayer` tests: removing an In-ring Portal player sends them nothing, for Remove and Ask again, and their Telegram Hitman still gets the inherited Target; removing a Telegram player sends what it sends today.
- [x] Engine test: a Deathmatch started with a `web-e1` player with `chatId: null` puts them in the ring, and their Target message carries `chatId: null`.
- [x] Scan test: with a Portal owner and a Portal scanner the Kill is recorded as for Telegram players, and both messages carry `chatId: null`.
- [x] Emulator test: two `send` calls at once for one player lose no message; a message with a `qr` is not stored; the live cache then holds the document.
- [x] Failure test: a write that fails for one player is logged, `send` still resolves, and the other player's messages are written.
- [x] CHANGELOG line under Unreleased, Added.
- [x] Existing tests still pass (`npm run build` and `npm test`), with no expected Telegram text or recipient changed.

## Comments

- 2026-12-29, built:
  - `src/store/portalMessages.ts` (new): `PortalMessage`, `addMessages`, `portalMessageStore(db)` and `splitSend`.
  - `src/main.ts`: `roundStore`'s callback is `splitSend((m) => queue.send(m), portalMessages.send)`.
  - `src/bot/sendQueue.ts`: `Outbound.chatId` is `number | null`; the queue takes only `TelegramMessage`. No runtime change.
  - `src/engine/resend.ts` skips a player with no chat; `src/engine/roster.ts` leaves out the Removed or Ask again message for one. `src/engine/round.ts` and `scan.ts`: types only.
  - `src/store/live.ts`: `portalMessages` in `LiveState`, from its own listener, which `ready` does not wait for.
  - `src/store/players.ts` and `namelist.ts`: types and comments.
  - Tests: `src/store/portalMessages.test.ts` (new) and one case each in the resend, roster, round and scan tests. `src/restart.test.ts` also needed a cast to compile, which the ticket does not list: its stand-in hands every message to the queue.
  - `npm run build` and `npm test` pass, with the Firestore emulator and without it (emulator tests then skip).
