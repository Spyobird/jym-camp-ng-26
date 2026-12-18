# A permanent Show my code button below the text box

Type: task
Status: resolved

## Goal

Every player on the Roster has a "💀 Show my code" button below the text box of their chat with the bot, all night, so a pulled player does not have to find Menu → `/code` or scroll back to an inline button.

## Decisions (user, 2026-12-18)

1. **A persistent reply keyboard** with one button, "💀 Show my code". A tap posts that text as a message in the chat; the bot answers with the QR code as it does for `/code`.
2. **Always on** for everyone on the Roster, including between Rounds. It is never removed. A tap outside a Round gets the same refusal reply as `/code`.
3. **`/code` and the inline [Show my code] buttons stay** (Joined, and the expired-code message).

## Scope

Vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). Never call the real Telegram API: test with a stubbed `Api`, as `src/bot/sendQueue.test.ts` and the bot tests do. Real phones are the human's check. Nothing is deployed by an agent.

### The button (`src/bot/sendQueue.ts`, `src/bot/bot.ts`)

- One exported reply keyboard beside `showMyCodeButton`: grammY `new Keyboard().text('💀 Show my code').persistent().resized()`. Keep the label in one constant, shared by the keyboard and the handler.
- `bot.hears(<label>, ...)` runs the same `code(ctx)` path as `/code`, with the same stale guard: a message more than `STALE_CODE_REQUEST_MS` old gets no code and no reply (ticket 39). The inline button's `shortcut:` comment stays true for the inline button only.
- The handler must sit before the name-search handler, so the label is never searched as a name.

### Getting the keyboard onto every phone

Telegram shows a reply keyboard once any message carries it, and keeps it until it is removed. A message can carry one `reply_markup`, so messages with an inline keyboard cannot carry it.

- The send path attaches the reply keyboard to every outbound message that has no other `reply_markup` (the `sendText` call in the send queue, both `sendMessage` and `sendPhoto`). Players who claimed before the deploy get it with their next bot message; no broadcast is added.
- The `/code` and tap refusal replies in `bot.ts` (`ctx.reply`) carry it too.
- At Claim: Joined keeps its inline [Show my code] button, so it cannot carry the keyboard. Check which message a newly joined player gets next; if nothing would reach them before their first Round message, that is acceptable (the Round start message carries it), and say so in Comments.
- The `reply_markup` parameter types in `photoSender` and `replyWithPhoto` widen from `InlineKeyboardMarkup` to include the reply keyboard.

### Docs

- Update the Show my code parts of the Message catalogue and "Step 1: minting the code" in [spec.md](../spec.md), and the test checklist with a phone check: the button is visible after the first message, survives closing and reopening the chat, and a tap shows the code.

## Not in scope

- Removing the keyboard between Rounds or for dead players.
- Changing `/code`, the inline buttons, the Menu command list, or the code's 2-minute life.
- A Mini App or Menu button change.

## Acceptance

- [x] Bot test: a "💀 Show my code" text message in a Round mints a code exactly as `/code` does; outside a Round it gets the refusal reply.
- [x] Bot test: the same text with a message date more than 2 minutes old gets no code and no reply.
- [x] Bot test: the label is not treated as a name search.
- [x] Queue test (stubbed API): a plain message and a Target photo each go out with the reply keyboard (`is_persistent` and `resize_keyboard` set); a message with the inline [Show my code] button goes out with the inline button only.
- [x] Bot test: `/code` and the inline button still work.
- [x] Spec and Test checklist updated.
- [x] Existing tests still pass.
- [ ] Human, on a real phone (iOS and Android): the button shows, stays, and works. Unticked until done.

## Comments

- 2026-12-18, built:
  - `src/bot/sendQueue.ts`: `showMyCodeLabel` ("💀 Show my code") and `showMyCodeKeyboard` (`new Keyboard().text(showMyCodeLabel).persistent().resized()`) beside `showMyCodeButton`. The queue sends every message with the keyboard unless it has `showMyCode` (then the inline button only): both paths of `sendText` (`sendMessage` and the Target photo) and also the QR code photo, which had no `reply_markup` either. `photoSender`'s `reply_markup` type widens to `InlineKeyboardMarkup | ReplyKeyboardMarkup`.
  - `src/bot/bot.ts`: the stale guard moves into `codeUnlessStale`, used by `bot.command('code')` and a new `bot.hears(showMyCodeLabel)`, registered before the name search. The Show my code refusal reply (`ctx.reply` in `code()`, so also for the inline button) carries the keyboard. `replyWithPhoto`'s type widens as the ticket asks; its callers still pass inline keyboards only.
  - Not given the keyboard: the join flow replies (Join prompt, No match, Too many, Said no, Already claimed, Bad join link, Already on the Roster), which go to accounts not yet on the Roster or answer a join tap; and Is this you?, Which one is you?, Joined and Code expired or used, which carry inline buttons. The label from an account not on the Roster is handled as Show my code, whose refusal is empty for them: no reply, no name search.
  - A newly joined player gets nothing from the bot after Joined until the Round start (or, for a late joiner, their first Rotation Target), so that is where the keyboard first appears. Accepted by the ticket. A removed player keeps the keyboard; a tap gets no reply.
  - Tests: bot tests for the tap in play (mints as `/code`), stale tap (no code, no reply), the label off the Roster (no name search, no reply), and the refusal with the keyboard from the inline button, `/code` and the tap. Queue test for a plain message, a Target photo and a [Show my code] message; existing exact-payload queue tests now expect the keyboard.
  - Docs: spec Delivery rules (new bullet), Commands and buttons, the Show my code catalogue row, and Step 1 (the three ways to tap, and the 2-minute stale rule); test checklist section 3 has the phone check.
  - Left for a human: the phone check on iOS and Android (the button shows after the Round start, survives closing and reopening the chat, and a tap shows the code).
