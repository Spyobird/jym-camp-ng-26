# Fix: Target delivery, busy moments and outages

Type: task
Status: resolved

## Goal

Every player gets every Target, scans stay fast when many people act at once, and an outage never stops the service. From the 2026-12-29 review; each item was reproduced there. Reproduce it again as a failing test before fixing it.

## Scope

1. **Commands collide** (`src/store/rounds.ts`): every command reads the whole Game, so two at once conflict and wait seconds. Run `runCommand` calls one after another inside the process. A command that hangs must not hold the rest for more than about 10 seconds. The Firestore transaction stays as the guard between instances.
2. **A lost commit reply reruns the command** (`src/store/rounds.ts`): the client retries against its own committed write, so a Rotation is stored but nobody is messaged, +1 Bonus Kill becomes +2, and a good scan reads as a dead code. Give each call an ID, write it as one field on `config/current` in the same transaction, and when a retry finds its own ID there, return the first attempt's outcome and send its messages once.
3. **A Rotation applied by an instance that then died** leaves players without their Target. About 10 seconds after this process sees `currentRotation` advance, call `queue.resend()`. Its own checks keep players who already got theirs from getting it twice.
4. **The send queue waits for each reply** (`src/bot/sendQueue.ts`), so 50 Targets take 7 to 17 seconds. Start sends 40 ms apart without waiting. Keep: order per player, the 429 hold for everyone, retries, the re-send rules, and `resend` seeing messages in flight as pending. Drop a player's queued code when a newer one is queued. Correct the "about 2 seconds" comment if it is still wrong.
5. **A hung read holds the queue**: give `targetsHeld` a time limit; as today, a failed check sends the message.
6. **A failed scan or code request is silent** (`src/bot/bot.ts`): reply `🕶 That didn't go through, 47. Try again.` (wording for the user to review).
7. **A handler that fails after 10 seconds stops the process** (`src/bot/transport.ts`, `onTimeout: 'return'`): catch it so it is only logged.
8. **Boot waits for Telegram** (`src/bot/transport.ts`): do not await `setWebhook`, so the panel and board open while Telegram is slow.
9. **Logs hold the bot token and Target names** (`sendQueue.ts`, `bot.ts`, `transport.ts`, `main.ts`): log only what is needed of a Telegram error, never the error object, its payload or a URL.
10. **Login accepts any body size** (`src/web/app.ts`): the existing `bodyLimit`, 1 KB, on `/api/login`.
11. **Tests for wiring nothing covers today**: `targetsHeld` true and false in play, after a tick and in a Pause; `startDriver` going on after a failed command; `live.ts` following a second Round; Outcome writes merging on the real store (scan, then Remove, read the documents, a refusal's messages sent); a late joiner's claim writing their participant; `answerCallbackQuery` failing while the button still works.

## Not in scope

- Handling SIGTERM. Queued non-Target messages lost in a restart stay lost.
- A Hitman left on a dead Target when a restart falls between two messages: rare, fixed at the next Rotation.
- A cooldown per Telegram account.

## Acceptance

- [x] A test for each of 1 to 10 that fails without its fix, and the tests in 11.
- [x] 50 Targets with a 200 ms stubbed Telegram go out in under 4 seconds, each player's messages in order.
- [x] CHANGELOG lines under Unreleased.
- [x] `npm run build` and the repo's tests pass, the emulator ones included.

## Comments

- 2026-12-29, built. Items 1 to 10 each reproduced as a failing test before the fix; the tests of 11 cover wiring that already worked (the `answerCallbackQuery` one also checks the logs, which failed).
  - `src/store/rounds.ts`: `inTurn` runs `runCommand` calls one after another; a command waits at most 10 s in all for those before it, then runs beside them on the transaction's guard. `config/current` gets `commandIds`, the last 50. Each attempt of a call has its own ID, not one ID per call: attempts can draw different rings, so the outcome returned must be that of the attempt that committed.
  - `src/driver.ts`: 10 s after the cached Round shows a new Rotation (or a new Round), `resend` runs. The first Round seen after boot counts too.
  - `src/bot/sendQueue.ts`: sends start 40 ms apart, at most one in flight per player. A 429 puts its message back at the front and holds everyone. A newer code takes the older one out, also while it waits to retry. `targetsHeld` has 3 s. `reason(err)` is what logs hold of an error. "About 2 seconds" is now right, so the comment stays.
  - `src/bot/bot.ts`, `src/bot/messages.ts`: `tryAgain`. `src/bot/transport.ts`: `handleUpdate` never rejects; `setWebhook` is not awaited. `src/web/app.ts`: 1 KB on `/api/login`. `src/main.ts`: logs only (no test covers it).
  - The Firestore test of two drivers now uses two stores, as one store runs its commands in turn.
  - For the user to review: `🕶 That didn't go through, 47. Try again.`
  - Known limits: 50 other commands committing between a lost reply and its retry would push the ID out, and the command would run again. The re-send's own Game read has no time limit, and one that fails at boot or after a Rotation is tried again only at the next Rotation, unless a send has failed.
- 2026-12-29, review fixes:
  - `src/store/rounds.ts`: one stored ID was lost when another command committed before the retry (a hung commit let past after 10 s, or a second instance), so a Kill went untold and +1 Bonus Kill became +2. `config/current` now keeps the last 50 IDs. Emulator tests for both cases.
  - `src/bot/sendQueue.ts`: the 40 ms pace and the 429 hold now also apply after the `targetsHeld` check, so a stall in it releases no burst. A message caught by a hold after its check is checked again when the hold ends.
  - Tests added for behaviour nothing pinned: the longer of two 429 waits counts, a superseded code is not sent again after a 429, and the outcome returned is that of the attempt that committed. Each fails with its behaviour undone.
  - The Firestore tests use a random project ID: files that started in the same millisecond shared one, which made them flaky.
