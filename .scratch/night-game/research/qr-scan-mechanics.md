# QR scan mechanics

Research for [QR scan mechanics](../issues/11-qr-scan-mechanics.md). Sources read on 2026-11-28. No phone was used: everything marked **Inferred** or **Test** is unverified.

Sources:

- [F] Bot features, Deep Linking: https://core.telegram.org/bots/features#deep-linking
- [L] Deep links (client behaviour): https://core.telegram.org/api/links#bot-links
- [W] Mini Apps: https://core.telegram.org/bots/webapps
- [E] Mini App web events (client behaviour): https://core.telegram.org/api/web-events
- [A] Bot API reference: https://core.telegram.org/bots/api
- [J] Official Mini App script: https://telegram.org/js/telegram-web-app.js

## Summary

Put a deep link, `https://t.me/<bot>?start=<token>`, in the QR code. The Hitman scans it with the phone's own camera, Telegram opens the bot chat, the Hitman taps Start, and the bot receives `/start <token>` from the Hitman's account. This needs no web page and no hosting beyond the bot. The one thing the docs cannot confirm is the hand-off from the phone camera to the Telegram app, so it needs a test on real iOS and Android phones.

The Mini App scanner is a sound second choice that keeps the Hitman inside Telegram, at the cost of one web page and a server check. Because the scanner returns the raw QR text, the same deep-link code works for both, so the choice can be changed after the device test without changing the codes.

The token should be minted when the Target asks for their code, used once, and expire after a few minutes. That beats changing codes each Round.

## 1. Deep link in a QR code

### What the docs state

- Link form: `https://t.me/<bot_username>?start=<parameter>`, or `tg://resolve?domain=<bot_username>&start=<parameter>` [L].
- Characters: "A-Z, a-z, 0-9, _ and - are allowed." Length: "The parameter can be up to 64 characters long." Telegram recommends base64url for binary content [F]. The client doc says the same: "up to 64 base64url characters" [L].
- What the bot gets: for `?start=airplane` the bot receives the message `/start airplane` [F]. It arrives as an ordinary message, so it carries the sender's user ID, which is how the bot knows who scanned.
- Already-started bots: when the link is opened, "the text input bar should be replaced with a Start button (even if the user has already started the bot)" and the client sends the parameter when that button is tapped [L]. So the payload is delivered to a bot the scanner has already started, but only after one tap on Start.
- The docs say nothing about QR codes or about the phone camera. They describe only what a Telegram client does once it is handed the link.

### Inferred

- A QR code is only a carrier for the URL. The phone camera reads the URL, and the operating system hands `t.me` links to the Telegram app if it is installed. Otherwise the link opens the `t.me` page in the browser, which has a button to open Telegram.
- A scan therefore costs the Hitman: open camera, point, tap the link banner, tap Start. Four actions, two apps.
- The `/start <token>` message stays visible in the Hitman's chat. Harmless if the token is single use.
- The Start button does not send anything until tapped, so a Hitman who scans and walks off has recorded nothing. The bot should confirm the Kill in the chat so both players see it.

### Test on real phones

- iOS Camera and at least two Android camera apps (Google Camera or Lens, Samsung): does the scan open the Telegram app at the bot chat, or a browser page first?
- Does the Start button appear for a player who has already started the bot, on both platforms, and does tapping it deliver `/start <token>`?
- Does it still work if the player has muted, archived, or cleared the bot chat?
- Time from pulling out the phone to the bot's confirmation, in the dark, scanning a phone screen at low brightness.

## 2. Mini App QR scanner

### What the docs state

- `Telegram.WebApp.showScanQrPopup(params[, callback])` "shows a native popup for scanning a QR code". The page gets a `qrTextReceived` event, or the callback, with the text of each code; returning `true` from the callback closes the popup. Available from Bot API 6.4. `scanQrPopupClosed` fires if the user closes it, from Bot API 7.7 [W].
- The only parameter is `text`, a caption of 0 to 64 characters [W][J]. The docs give no limit on the scanned text's length or characters.
- The client scans continuously until closed, and emits the closed event "if the scan QR code popup cannot be opened due to permission issues" [E].
- The docs do not say which Telegram apps implement the scanner.
- Hosting: the Mini App is a web page at "An HTTPS URL" [A, WebAppInfo]. Plain HTTP is allowed only in Telegram's test environment [W]. The page loads the official script [J].
- Ways for a Hitman to open it, and how the result gets back:
  - Inline button with `web_app`, "Available only in private chats between a user and the bot" [A], or the bot's menu button, which behaves the same [W]. The page receives the user's ID in `initData`; it must send `initData` and the scanned text to the server itself, and the server must validate `initData` with HMAC-SHA-256 keyed from the bot token and check `auth_date` [W].
  - Reply-keyboard button with `web_app`. The page can call `sendData(data)`, which sends up to 4096 bytes to the bot as a service message (`web_app_data`) and closes the Mini App. "This method is only available for Mini Apps launched via a Keyboard button" [W]. The message comes from the Hitman's account, so no `initData` check is needed.
  - Link `https://t.me/<bot>?startapp=<value>`, which passes the value to the page as `start_param` and `tgWebAppStartParam` [W]. Not needed here.

### Inferred

- Hosting adds nothing new to the chosen stack: Cloud Run serves HTTPS on its default address, and the service already serves React pages.
- The scanner exists on the iOS and Android apps and probably not on Telegram Desktop or Web. Players use phones, so this only matters for testing at a desk. The page should check `isVersionAtLeast('6.4')` and tell the player to scan with the camera instead if it fails.
- A scan costs the Hitman: open the bot chat, tap Scan, point. Three actions, one app, and the result can be shown on the same screen. Telegram needs camera permission the first time.
- The reply-keyboard route with `sendData` is the least code: one static page, no server endpoint, no HMAC check. Its cost is a permanent keyboard button in every player's chat.

### Test on real phones

- That the scanner opens on current iOS and Android Telegram apps, and what the player sees when camera permission was denied.
- Scanning a phone screen in the dark.

### Which fits

| | Deep link + phone camera | Mini App scanner |
|---|---|---|
| To build | Nothing beyond a `/start` handler | One page, plus an endpoint with an `initData` check or a `sendData` handler |
| Hosting | None | HTTPS page (Cloud Run gives this) |
| Hitman's actions | About four, across two apps | About three, inside Telegram |
| Main risk | Camera to Telegram hand-off, undocumented | Scanner support and camera permission, undocumented |
| Payload | 64 characters, `A-Z a-z 0-9 _ -` | No stated limit |

Start with the deep link. Add the Mini App scanner only if the device test shows the camera hand-off is slow or unreliable. The codes stay the same either way: the Mini App would read the deep-link URL and take the token from it.

## 3. Making and showing the code

### What the docs state

- `sendPhoto` accepts a file uploaded as multipart form data, an HTTP URL, or a `file_id`. Limits: 10 MB, width plus height at most 10000, ratio at most 20; 5 MB when sent by URL. Caption 0 to 1024 characters [A].
- `protect_content`: "Protects the contents of the sent message from forwarding and saving" [A]. Screenshots are not mentioned.
- `deleteMessage`: a bot can delete its own messages in a private chat if sent less than 48 hours ago [A].
- The Bot API has no method that makes a QR image.

### Inferred

- The service makes the image itself with a QR library, as a PNG in memory, and uploads it with `sendPhoto`. No bucket or public URL is needed.
- Size: `https://t.me/` plus a bot username of up to 32 characters plus `?start=` plus a 22-character token is under 80 characters. That is a small QR code, easy to read off a phone screen. Use a short bot username and medium error correction.
- Token: 16 random bytes in base64url is 22 characters, well inside the 64 limit and already in the allowed character set. Keep it opaque and look it up in Firestore. Do not put a player ID or a signature in it; there is no need and it lengthens the code.
- Flow: the Target taps a "Show my code" button, the bot mints a token and sends the photo with `protect_content` on. After a Kill or at expiry the bot deletes the photo.

### Should codes expire or change each Round

A code that only changes each Round is weak: a screenshot taken early in a Round stays usable for the rest of it. The rule from [Death entry flows](../issues/08-death-entry-flows.md), that a scan counts only if the scanned player is the scanner's current Target, already limits the damage to a Hitman who holds a screenshot of a player who later becomes their Target.

Stronger and no harder to build: mint on demand, single use, short life.

- A token is created only when the Target asks for their code, so no code exists to screenshot before a pull.
- It dies on first accepted scan, or after a few minutes, whichever comes first.
- Asking for a new code cancels the old one.

What is left is collusion: a Target can show a code, or send a screenshot, to a Hitman who never pulled. That is already accepted in Death entry flows.

### Test or decide

- **Test**: whether `protect_content` stops screenshots of the code on iOS and Android. Do not rely on it.
- **Decide**: the code's lifetime. Two minutes is a starting point.
- **Decide**: what happens when a Rotation falls between the pull and the scan. The scanner is then no longer the Target's Hitman and the scan is refused, which sends the death to HQ. A short grace period after each Rotation would avoid that, but it is a game rule, not a Telegram limit.
- **Decide**: whether a refused scan (wrong Target, expired code) tells the Hitman why.
