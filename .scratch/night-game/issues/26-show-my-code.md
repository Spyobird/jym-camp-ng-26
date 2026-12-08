# Show my code: mint a one-use QR code

Type: task
Status: resolved
Blocked by: 23

## Goal

A player taps Show my code (or sends `/code`) and gets a one-use QR code of the bot's deep link, good for two minutes and only for their mint-time Hitman, or the refusal that fits their state.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md).

**Conventions this ticket relies on**
- Pure rules go in `src/engine/` (no Telegram, Firestore or clock imports; time and randomness are passed in). Put the refusal choice there as a pure function of the player and Round state.
- Every state-changing action goes through `runCommand` in `src/store/` (built in [Set up and start a Deathmatch Round: Rotation zero and first Targets](23-start-deathmatch-round.md)): one Firestore transaction that reads what the command needs, calls a pure engine function, and gets back either a refusal or writes plus outbound messages; it commits, then hands the messages to the send queue (`src/bot/sendQueue.ts`).
- Message text lives in `src/bot/messages.ts` as functions returning the exact text, stand-ins (`Ana L`) filled from live data.
- A participant is In ring exactly when their id is in `round.ring`. Participant `state` is `alive`, `dead`, `waiting` or `removed`. A Roster player with no participant doc in the current Round is Not in this Round.

**Entry points**
- The inline `[Show my code]` button (under Joined, sent by [Join in the bot and see the Roster on the admin panel](21-join-and-roster.md), and under the owner's "Code expired or used" refusal, sent by [Death by scan: checks, Kill, ring repair, refusals on both phones](27-scan-kill.md)) and the `/code` command do exactly the same thing. Answer the button's callback query so the button stops spinning.

**Refusals** (nothing is minted; the player's existing live code, if any, is left as it is). Checked in this order, first match wins:
1. Not joined (never joined, unfinished join, removed) or awaiting a name (including after Ask again): not offered, no reply (spec, Commands and buttons, What the bot offers).
2. No Round running (before the first Round, or after Confirm result): `🕶 No Round is running. You're on the books as Ana L.` (their Roster name).
3. Dead in Deathmatch, or an NPC in Battle Royale: `💀 You're already down. Nothing to show.`
4. Round in Pause, Safe period, Wrap-up or Final arena: `🕶 Nobody is fair game right now. If your sash was pulled before the stop, report to HQ.` (The Final arena gets its own wording later, in [Final arena: arena deaths and confirming the winner](38-final-arena.md).)
5. Alive and Waiting (Deathmatch late joiner, Returned or revived player; revived Battle Royale player): `🕶 You're not in play yet. Your Target arrives at the next Rotation.` (new Handler-voice line, default, not in the spec; flag for the user's review).
6. Not in this Round (joined during a Battle Royale Round or a Wrap-up): `🕶 You're in from the next Round. Nothing to show yet.` (new Handler-voice line, default, not in the spec; flag for the user's review).

The order between 3 and 4, and 4 before 5 and 6, is a default, not in the spec: the spec gives each refusal but not which wins when two apply (a dead player during a Pause gets "already down").

**Mint** (player In ring, Round in Playing), in one `runCommand` transaction:
- Create `codes/{token}`:
  - `token`: 16 random bytes encoded base64url, 22 characters. Opaque: no player id, no signature; it is looked up in Firestore.
  - `owner`: the player who tapped.
  - `hitman`: the owner's current Hitman at this moment (the mint-time Hitman: the previous player in `round.ring`).
  - `round`: the current Round id.
  - `mintedAt`: the service's time when it handles the tap (not a Telegram date).
  - `state`: `live`.
- Set every earlier `live` code of the same owner to `cancelled`, whether or not it had expired. One live code per owner.
- A player alone in the ring has no Hitman. The spec lists no refusal for this, so mint with `hitman` empty; every scan of that code then fails as "Not your Target".

**Send**
- Deep link: `https://t.me/<bot_username>?start=<token>` (bot username from the bot's own `getMe`). Under 80 characters.
- Render it as a PNG QR code in memory, medium error correction. The Bot API has no QR method; no storage bucket and no public URL.
- `sendPhoto` with `protect_content` on and the caption:
  `💀 Ana L`
  `Hold this up for your Hitman's camera. It burns in 2 minutes.`
  (the owner's own Roster name).
- Send it through the send queue like every other message.

## Not in scope

- Redeeming a code, the scan checks and the "Code expired or used" message that carries the button: [Death by scan: checks, Kill, ring repair, refusals on both phones](27-scan-kill.md).
- Final arena refusal wording: [Final arena: arena deaths and confirming the winner](38-final-arena.md).
- The Joined message and registering `/code` in the command menu: [Join in the bot and see the Roster on the admin panel](21-join-and-roster.md).
- Checking every handler against old re-delivered updates: [Target re-send after a restart or failed send](39-target-resend-after-restart.md).
- Deleting the code photo after use or expiry, and a command to see one's Target again: not built (see Open questions).

## Spec sections

In [spec.md](../spec.md):
- Death by scan: Step 1: minting the code; Step 2: the deep link
- Token and code rules: Lifetime; Show my code refusals
- Commands and buttons: Player states; What the bot offers (Show my code row and the bullets under the table)
- Message catalogue: Codes, deaths and corrections (Show my code); Show my code refusals
- Telegram platform constraints: deep-link payload; `sendPhoto`; no QR method
- Join flow: Before and between Rounds

## Acceptance

- [x] Unit test (pure): the refusal choice for each state: not joined, awaiting name, no Round, dead (Deathmatch), NPC, each of Pause, Safe period, Wrap-up and Final arena, Waiting, Not in this Round; and mint for In ring in Playing. Include a dead player during a Pause (gets "already down").
- [x] Unit test: the token is 22 characters from `A-Z a-z 0-9 _ -` (fits the deep-link payload rule).
- [ ] Integration test (emulator): a second tap cancels the first code; exactly one `live` code exists for the owner afterwards.
- [ ] Integration test: the code stores the owner's current Hitman from `round.ring`, the current Round id and `mintedAt`.
- [ ] Manual, localhost: with a Round in play, tap Show my code → a QR photo arrives with the caption carrying your Roster name; the phone's camera reads it as `https://t.me/<bot_username>?start=<22 characters>`.
- [ ] Manual: `/code` does the same as the button.
- [ ] Manual: before any Round, tap Show my code under Joined → the "No Round" refusal with your Roster name.
- [ ] Manual, [test-checklist.md](../test-checklist.md) line 32, minting half: mint a code and note the time; the scan half is checked in [Death by scan: checks, Kill, ring repair, refusals on both phones](27-scan-kill.md).

## Open questions

- **Code for a player alive but not in the ring** (spec Open questions, bot 3): build to the spec's principle (never mint a code that could never be scanned): refuse with the two new lines above. The wording and the refusal are defaults the user may overturn.
- **Command name** (bot 6): `/code`. A default the user may overturn.
- **Re-send Target on request** (bot 8): build to the spec: no such command.
- **Deleting the code photo** (bot 18): build to the spec: not built.

## Comments

Built without the Firestore emulator (Java here is 1.8) and without Telegram. Pure choice and mint: `showMyCode(game, playerId, token, now, botUsername)` in `src/engine/code.ts`; QR PNG: `qrPng(text)` in `src/bot/qr.ts`; handlers for `/code` and the `code` button in `src/bot/bot.ts`.

Not verified:
- **Firestore code never run**: the code writes in `runCommand` (`src/store/rounds.ts`) and the `awaitingName` roster field. The emulator test (second tap cancels the first, exactly one live code; stored Hitman, Round id, `mintedAt`) is written and skips without the emulator: `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store`. Those two boxes are unticked; the same fields are checked in the pure test.
- **Manual lines not run** (they need real Telegram accounts). A rendered PNG of `https://t.me/night_game_bot?start=<22 chars>` (410x410 px) decodes back to the same link with OpenCV's QR reader; not tried on a phone camera or a dim screen.
- The bot tests check the button is answered, the "No Round" refusal for the button and `/code`, and the token format; the queue test checks `sendPhoto` with `protect_content` and the caption.

Decisions for later tickets:
- `codes/{token}` = `{ token, owner, hitman, round, mintedAt, state }` (`Code` in `src/engine/round.ts`); `mintedAt` is epoch ms; `hitman` is `''` for a player alone in the ring; `state` is `'live' | 'cancelled'` (ticket 27 adds its used state).
- `Outcome` may carry `code`: `runCommand` then reads the owner's live codes in the same transaction, sets them `cancelled`, and creates the new one. So the one-live-code rule lives in the store, not the engine.
- `Outbound.qr`: when set, the queue sends a `sendPhoto` of that text as a QR code with `text` as the caption and `protect_content` on.
- `Game.roster` entries now carry `awaitingName` (true while the player owes a name, including after Ask again).
- An empty refusal string means "not offered": the bot sends no reply.
- `createBot(token, players, rounds)` now takes the round store; `src/main.ts` builds `rounds` first with `(m) => queue.send(m)`.
- New dependency: `qrcode-generator` (no dependencies of its own); the PNG is encoded by hand with `node:zlib`. Module size 10 px, 4-module quiet zone.
- The two new refusal lines (Waiting, Not in this Round) and the refusal order are defaults for the user's review.
