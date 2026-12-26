# Broadcast: a GM's message to every player

Type: task
Status: resolved

## Goal

A GM types a message on the admin panel and the bot sends it to every player on the Roster, so the GMs can announce a side quest, or anything else, mid-game.

## Decisions (user, 2026-12-26)

1. **One-way.** Not a chat: players' replies are not shown on the panel.
2. **Everyone on the Roster**: every player at the time, in any state, including dead players, NPCs and players not in the Round.
3. **Any time**: in every panel state, with or without a Round.
4. **A confirm tap** that shows the recipient count ("Send to 47 players?").
5. **A fixed first line**, `📣 Word from HQ, 47:`, then the GM's text exactly as typed.
6. **Not on the TV board.**
7. **No side-quest record**: a Broadcast is free text; the system does not know which quest it is.

## Scope

Vocabulary in [GLOSSARY.md](../../../GLOSSARY.md) (Broadcast). Rules in [spec.md](../spec.md): Admin panel, Broadcast; Message catalogue, Broadcasts and Bonus Kills; the 📣 row of the emoji table; the Broadcast row of Control availability. Never call the real Telegram API: test with a stubbed `Api`. Nothing is deployed by an agent.

- **Engine**: a `broadcast(game, text)` command returning an `Outcome` with one message per Roster player (`roundId` the current Round's id, or `''` with no Round, as `removePlayer` does) and no other write. Refused when the trimmed text is empty or over 4000 characters. Add `Broadcast` to the availability table in `src/engine/controls.ts` (every state, confirm tap) and check it through `notOffered` as the other commands do.
- **Message**: `broadcastMessage(text)` in `src/bot/messages.ts`: the first line, a newline, the text. It goes through the send queue as plain text (no `parse_mode`, so the GM's `*` or `<` is sent as typed) and so carries the Show my code keyboard.
- **Route**: `POST /api/admin/broadcast` in `src/web/app.ts` with `{ text }`, behind the passcode like the other admin routes. A non-string `text` is a 400. A refusal is a 409 with the reason, as the other routes do.
- **Panel**: a Broadcast area in `web/admin.tsx`: a text box, Send, and the confirm tap with the Roster count; after sending, "Sent to N players" and the box cleared. A refusal is shown as the other controls show theirs.

## Not in scope

- Showing Broadcasts on the TV board, storing them, or a list of past Broadcasts.
- Players' replies (they get no answer, as any text a Roster player types today).
- Sending to some players only, photos or formatting.
- Taking a Broadcast back.

## Acceptance

- [x] Engine test: a Broadcast queues one message per Roster player, dead players, NPCs and players not in the Round included, and none to a removed player; with no Round running too.
- [x] Engine test: empty, spaces-only and over-4000-character text are refused, with nothing queued.
- [x] Message test: the text follows the fixed first line exactly as typed, Markdown and HTML characters included.
- [x] Route test: a Broadcast without the passcode is refused; a non-string `text` is a 400; a refusal is a 409.
- [x] Control availability: Broadcast is offered in every state, with a confirm tap.
- [x] CHANGELOG line under Unreleased, Added.
- [x] Test checklist: a phone check that a Broadcast arrives on a real phone, under the fixed first line, with the Show my code button still there.
- [x] Existing tests still pass.
- [ ] Human, on a real phone: the Broadcast arrives. Unticked until done.

## Comments

- 2026-12-26, built:
  - `src/engine/broadcast.ts`: `broadcast(game, text)` checks `notOffered(game, 'Broadcast')`, refuses a trimmed-empty text ("Type a message first.") or one over `MAX_BROADCAST` (4000) characters, and returns one message per `game.roster` player through `toEach`, `roundId` the current Round's or `''`, with no other write. The text is sent untrimmed, exactly as typed.
  - `src/engine/controls.ts`: `Broadcast: [ALL, true]` in the availability table.
  - `src/bot/messages.ts`: `broadcastMessage(text)`, `📣 Word from HQ, 47:` then a newline and the text. The send queue has no `parse_mode` anywhere, so it goes as plain text with the Show my code keyboard, unchanged.
  - `src/web/app.ts`: `POST /api/admin/broadcast` with `{ text }`, behind the passcode; a non-string `text` is a 400, a refusal a 409; success answers `{ ok: true, sent: N }`.
  - `web/admin.tsx`: `BroadcastArea`, between Last result and Namelist, shown while `controls` has Broadcast (every state): a text box (`maxLength` 4000), Send, the confirm "Send to N players?" with the Roster count, then "Sent to N players." and the box cleared; a refusal shows as the other controls show theirs.
  - Tests: `src/engine/broadcast.test.ts` (recipients with and without a Round, the dead, a player not in the Round, nobody removed; the text after the first line with Markdown and HTML characters; empty, spaces-only, 4001 refused and 4000 allowed); `src/web/app.test.ts` (200 with the count, 400, 409, 401). `controls.test.ts` and `wrapUp.test.ts` expect Broadcast in every state with a confirm tap. The app test's store stand-in no longer turns "no Round" into an empty Round when an outcome writes no Round.
  - Docs: CHANGELOG (Unreleased, Added); test checklist section 3 has the phone check.
  - Left for a human: the phone check (the Broadcast arrives under the first line, text as typed, Show my code button still there).
- 2026-12-26, review fixes: `web/admin.tsx` `BroadcastArea` disables Confirm Send and Cancel while the POST runs (a second tap could send twice; nothing server-side refuses a repeat) and calls `refresh()` after the send as the other controls do, so a 401 shows the sign-in. `src/web/app.test.ts` now removes a player through `/api/admin/players/:id/remove` before the Broadcast and checks they get nothing.
