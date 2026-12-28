# Fix: Target delivery, busy moments and outages

Type: task
Status: open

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

- [ ] A test for each of 1 to 10 that fails without its fix, and the tests in 11.
- [ ] 50 Targets with a 200 ms stubbed Telegram go out in under 4 seconds, each player's messages in order.
- [ ] CHANGELOG lines under Unreleased.
- [ ] `npm run build` and the repo's tests pass, the emulator ones included.
