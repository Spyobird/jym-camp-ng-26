# Real-phone scan test

Type: task
Status: resolved

## Question

Does the scan chosen in [QR scan mechanics](11-qr-scan-mechanics.md) work on real phones? That answer rests on Telegram's docs alone. With a throwaway bot, one iPhone and one Android phone, check:

- A QR of `https://t.me/<bot>?start=<token>` scanned with the phone's own camera opens the Telegram app at the bot chat, not a browser page.
- Start appears and delivers the token for a bot the scanner has already started, including when the chat is muted, archived or cleared.
- Whether `protect_content` stops a screenshot of the code.
- How long a scan off a phone screen takes in the dark.

Record the results per platform. If the camera route fails on either, repeat with the Mini App scanner (`showScanQrPopup`).

## Comments

2026-12-06: claimed. Test bot written at [scan-test-bot.py](../prototypes/scan-test-bot.py) (`/code` sends a protected QR of a one-use deep link; a scan replies with the token state, seconds since the code was sent, and the age of the message's date field). Waiting on the phone checks, which include the date-field check asked for in [Scan refusals and code lifetime](13-scan-refusals-and-code-lifetime.md).

2026-12-07, first scan (iOS, one account): the camera scan opened the Telegram app at the bot chat, Start appeared for an already-started bot and delivered the token, and the message date field was 1s old on arrival. Still to check: Android, a second account as scanner, muted/archived/cleared chat, screenshot of the code, timing in the dark, and the date field after a bot outage.

2026-12-07: no Android phone to hand. Elliot's call: assume the camera route works on Android. Recorded as an untested assumption and added to the rehearsal item on the map.

2026-12-07, more iOS results (one account): `protect_content` blocked a screenshot of the code. Start appeared and returned a valid token with the bot chat muted, archived and cleared. Scans off a phone screen in the dark took about 5s from the code being sent (bot log: 5s, 5s, 5s, 9s). The date field after an outage is not yet tested: the bot was never stopped during the attempt, so every reading was 0 to 1s. An `/outage` command was added to the test bot to run it.

## Answer

2026-12-07. Tested on one iPhone with one Telegram account, using the throwaway bot at [scan-test-bot.py](../prototypes/scan-test-bot.py). No Android phone was available.

| Check | iOS | Android |
| --- | --- | --- |
| Camera scan of the deep-link QR opens the Telegram app at the bot chat | Yes | Not tested, assumed |
| Start appears and delivers the token for an already-started bot | Yes | Not tested, assumed |
| Same with the bot chat muted, archived, cleared | Yes, all three | Not tested |
| `protect_content` stops a screenshot of the code | Yes | Not tested |
| Scan off a phone screen in the dark | About 5s from the code being sent | Not tested |

- **Date field**: with the bot deaf for 60s, three Start taps on one code during the gap were all delivered when it woke, with date fields 51s, 20s and 9s old (bot log). The field is the time of the tap, not of delivery, so the bot can use it to refuse scans that arrive late after an outage. Only the first tap was accepted; the two repeats were refused as already used.
- **Mini App scanner**: not tried, because the camera route did not fail on the one platform tested.
- **Open risk**: Android is assumed to behave the same (Elliot's call). The Android camera scan is on the map's rehearsal item and should be run as soon as an Android phone is to hand. The scanner was also the same account that requested the code; a second account was not tried.
- The test bot's token is in the git-ignored `.env` at the repo root; the bot can be rerun for the Android check with `uv run --env-file .env .scratch/night-game/prototypes/scan-test-bot.py`.
