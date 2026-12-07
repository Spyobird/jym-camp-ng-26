# Mini App scanner fallback (only if the Android scan fails)

Type: task
Status: open
Blocked by: 33

**Conditional.** Build this only if [Device check: Android scan and lock-screen preview (manual, early)](33-device-check.md) finds that the Android camera scan fails. If that check passes, this ticket is resolved as not needed and nothing here is built. If it is activated, it must not start until the user answers the blocking question under Open questions.

## Goal

A Hitman whose phone camera cannot open the deep link scans the Target's code with a scanner inside Telegram. The service takes the token from the scanned link and runs the same scan checks, so codes, tokens and rules do not change.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md).

**Conventions this ticket relies on**
- Web pages are React + Vite entry points under `web/`, served as static files by the same Hono process (`src/web/`). Add one entry point for the scanner page.
- The scan checks and the Kill are [Death by scan: checks, Kill, ring repair, refusals on both phones](27-scan-kill.md)'s, run through `runCommand` unchanged. Do not copy them: call the same handler with the token, the scanner's Telegram user id and a scan time.
- Any new text (bot or page) is written in the Handler voice and flagged for the user's review.

**The page**
- One HTTPS page served by the service, opened from the bot. It calls `Telegram.WebApp.showScanQrPopup` (Bot API 6.4 or later), which opens a native scanner inside Telegram and returns the raw text of the scanned code.
- Before scanning it checks `Telegram.WebApp.isVersionAtLeast('6.4')`; if that fails it tells the player to scan with the phone camera instead (new wording, flagged).
- It takes the token from the scanned `https://t.me/<bot_username>?start=<token>` link. Text that is not such a link is treated as an unknown token (check 1).

**The button and transport**: one of the two, per the blocking question:
- An inline `web_app` button. The page posts `initData` and the scanned text to the service. The service validates `initData` by HMAC-SHA-256 keyed from the bot token, checks `auth_date`, and takes the scanner's user id from it.
- A reply-keyboard `web_app` button whose page calls `sendData` (up to 4096 bytes). The data arrives as a `web_app_data` message from the Hitman's account; no `initData` check is needed. This costs a permanent keyboard button in every player's chat.

**The 30-second rule** on this path uses the timestamp the user picks (see Open questions); everything else in the check order is unchanged.

**Testing needs HTTPS**: a phone cannot open a Mini App served from localhost over plain HTTP. Test against the deployed service from [Deploy to Cloud Run with webhook, secrets and one always-on instance](40-cloud-run-deploy.md), or an HTTPS tunnel to localhost.

## Not in scope

- Anything, if the device check passes.
- Changes to codes, tokens, the check order, the refusal wording or the Kill: [Death by scan: checks, Kill, ring repair, refusals on both phones](27-scan-kill.md).
- Minting codes: [Show my code: mint a one-use QR code](26-show-my-code.md).

## Spec sections

In [spec.md](../spec.md):
- Known device facts and limits: Fallback if the Android camera scan fails
- Commands and buttons: What the bot offers (no in-chat scanner unless this is built)
- Death by scan: Step 4: the checks, in order
- Token and code rules: The 30-second scan-age rule

## Acceptance

- [ ] Unit test: token extraction from a deep link; non-link text is an unknown token.
- [ ] If the inline button is chosen: unit tests that a valid `initData` passes, a tampered one and a stale `auth_date` are refused.
- [ ] Unit test: a Mini App scan goes through the same check order and produces the same refusals and Kill as a camera scan.
- [ ] Manual, on the Android phone from the device check, over HTTPS: open the scanner from the bot, scan a Target's code → the Kill is recorded and both phones get the same messages as a camera scan.
- [ ] Manual: an old Telegram client (or a forced version check failure) shows the "scan with the camera" text.
- [ ] Re-run [test-checklist.md](../test-checklist.md) lines 11 and 12 using the Mini App scanner and record the results in [Device check: Android scan and lock-screen preview (manual, early)](33-device-check.md).

## Open questions

- **Mini App scan time** (spec Open questions, bot 21): **blocks this ticket if it is activated.** Which timestamp the 30-second rule uses on this path (the `web_app_data` message date, or the service's receipt of an `initData` post), together with the choice of the inline `web_app` button or the reply-keyboard `sendData` button. Do not start until the user answers.
