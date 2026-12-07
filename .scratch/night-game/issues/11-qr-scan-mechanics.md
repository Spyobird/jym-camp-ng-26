# QR scan mechanics

Type: research
Status: resolved

## Question

How does a Hitman's phone scan another player's code and get the result to the bot, with nothing to install? [Death entry flows](08-death-entry-flows.md) fixed that the code is shown by the bot on the dead player's phone. Find out from Telegram's Bot API docs:

- Whether a QR code of a deep link (`t.me/<bot>?start=<payload>`) scanned with the phone camera delivers the payload to a bot the scanner has already started, on both iOS and Android, and the payload's length and character limits.
- Whether a Telegram Mini App's built-in QR scanner is a better fit, and what it needs from hosting.
- How the bot can produce and show a per-player code image, and whether codes should expire or change each Round to defeat a screenshot.

## Answer

2026-11-28. From Telegram's docs only; no phone was used. Full findings and sources: [QR scan mechanics research](../research/qr-scan-mechanics.md).

1. **Mechanism**: the code is a QR of a deep link, `https://t.me/<bot>?start=<token>`. The Hitman scans it with the phone camera, Telegram opens the bot chat, the Hitman taps Start, and the bot receives `/start <token>` from the Hitman's account. The docs say the Start button appears even when the bot is already started. Nothing to host beyond the bot.
2. **Payload limits**: up to 64 characters, only `A-Z a-z 0-9 _ -`. A 22-character random token fits.
3. **Mini App scanner**: workable second choice (`showScanQrPopup`, Bot API 6.4+). It keeps the Hitman inside Telegram but needs one HTTPS page and a server-side check; Cloud Run covers the hosting. It reads the same deep-link codes, so it can be added later without changing them.
4. **Code image**: the Bot API cannot make a QR. The service makes a PNG and sends it with `sendPhoto` (10 MB limit) with `protect_content` on, when the Target taps "Show my code".
5. **Rotating codes**: do not use a code per Round. Mint a token when the Target asks, accept it once, expire it after about two minutes, and cancel it when a new one is requested.

Needs a test on real iOS and Android phones before it is relied on: that the camera scan opens the Telegram app at the bot chat, that Start delivers the payload for an already-started bot, and whether `protect_content` blocks screenshots. Open rule question: a Rotation falling between the pull and the scan makes the scan fail and sends the death to HQ.
