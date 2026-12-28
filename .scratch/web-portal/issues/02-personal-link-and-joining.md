# Personal link, session and joining

Type: task
Status: resolved
Blocked by: 01

## Goal

A GM taps No Telegram? on the desk page and shows a QR code. The player scans it with their phone's camera app, sees "Is this you?" with their name and photo, taps **Yes, that's me**, and is on the Roster. The desk page then shows "Joined on the Portal". The same link signs them back in later, as the same player.

## Scope

Rules in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). Message texts come from `src/bot/messages.ts`.

**Agents never call the real Telegram API, touch the deployed database or deploy.** Emulator tests skip without `FIRESTORE_EMULATOR_HOST`, as in `src/store/players.test.ts`; CI runs them.

### The key

- `Entry` in `src/store/namelist.ts` gains `portalKey?: string | null`. Missing means null: no migration, and `newEntry` stays as it is.
- New `Namelist` method `portalKey(entryId, newKey)`: one transaction that answers unknown entry; held by a Telegram account (`claimedBy` is set and is not `web-<entryId>`); or the key, storing `newKey` first if the entry has none. Two GMs asking at once get the same key. The caller passes `newToken()` from `src/bot/bot.ts`.
- `removePlayer` in `src/engine/roster.ts` writes `portalKey: null` beside `claimedBy: null`, for Remove and Ask again and for every player, since a Telegram player's entry may have a key too. The `released` fixture in `src/engine/roster.test.ts` changes to match.

### The claim (`src/store/players.ts`)

When `claim` writes a claim for an account with `chatId: null`, the same transaction sets `portalMessages/<userId>` to `{ messages: [{ at: Date.now(), text: decision.reply }] }`, replacing whatever was there. So a new holder of an entry never sees the previous one's messages, and the reply cannot be lost. A Telegram claim, and a claim that is not written (`onRoster`, `alreadyClaimed`, `badEntry`), leave the collection alone.

### `createApp` (`src/web/app.ts`)

New parameters, passed from `src/main.ts`:

- `players: Players`: the same `playerStore(db)` the bot gets.
- `publicBaseUrl: string | undefined`: `process.env.PUBLIC_BASE_URL`, an empty value counting as unset.

The callers in `src/web/app.test.ts` and `src/store/live.test.ts` need them too. In `.env.example`, `PUBLIC_BASE_URL` sits under "Webhook mode only", which is no longer true. Say: in webhook mode, the service's `https://` URL, as today; on localhost, optional, `http://<this computer's LAN address>:3000`, needed only for Portal links, so phones can open them; no trailing slash; polling ignores it otherwise. `WEBHOOK_SECRET` stays webhook only.

### Desk route

`GET /api/admin/namelist/:id/portal-qr`, behind the passcode, returns a PNG of `<PUBLIC_BASE_URL>/play#join=<entryId>.<portalKey>`, made with `qrPng` (`src/bot/qr.ts`).

- 404 unknown entry, 503 without `PUBLIC_BASE_URL`, 409 when a Telegram account holds the entry. Each has an `{ error }` a GM can read. No key is made on a refusal.
- `Cache-Control: no-store`.

`/api/admin/state` gives `portal: true` on a Namelist entry whose claiming player has `chatId: null`, and leaves the field out otherwise. It never carries a `portalKey`: keep listing fields one by one.

### Portal routes

Every `/api/play/*` response, errors included, is `Cache-Control: no-store`. A refusal's body is `{ error }`. Never log the key or put it in a body: it leaves only in the QR code and the `Set-Cookie` header.

**Body limit** (added 2026-12-29, from a security review): these routes are open to anyone, so `bodyLimit` on `/api/play/*`, ahead of the session check, answers 413 to a body over 1 KB before it is read.

**Session**: the cookie `player` holds `<entryId>.<key>`: `HttpOnly`, `SameSite=Strict`, `Path=/`, 30 days, `Secure` when `x-forwarded-proto` is `https`, as the admin cookie does. It is not signed. Every route but sign-in checks it against the entry's current `portalKey` in the live cache and answers 401 if it does not match. Sign-in checks the posted key the same way, with one shared helper. Two traps, for both:

- Wait for `cache.ready` before checking a key, as the bot does (`src/bot/bot.ts`). Otherwise every open page is told it is signed out each time the service restarts.
- An entry whose `portalKey` is missing, null or empty matches nothing, an empty key included. Compare in constant time with the `sha256` helper and `timingSafeEqual`, as the login does.

| Route | Result |
| --- | --- |
| `POST /api/play/sign-in` `{ entryId, key }` | 200 and the cookie. 401 with "This link no longer works. See HQ." for a wrong or cleared key, an unknown entry or a malformed body. 409 with `alreadyClaimed()` when a Telegram account holds the entry: no cookie, and a flag on the entry through `players.flag`. Check the key first, so a wrong key never flags |
| `POST /api/play/join` | "Yes, that's me": `players.claim` with `{ userId: 'web-<entryId>', chatId: null, telegramName: 'Portal', username: null }` for the session's entry. `joined`: 200; the claim has stored the reply. `onRoster` (a second tap): 200, nothing written. `alreadyClaimed`: 409 with that text; the claim's transaction has already flagged it. `badEntry`: 401 |
| `GET /api/play/state` | 200 with `{ joined, entryId, name, photoAt }`; `joined` is whether `web-<entryId>` is on the Roster. 409 with `alreadyClaimed()`, no name and no flag, when a Telegram account has claimed the entry since sign-in |
| `GET /api/play/photo/:entryId` | The JPEG from `photos.get`, for the session's own entry only. 404 for any other entry, for an entry with no photo, and when a Telegram account holds the entry |

Ticket 03 extends the last two.

### Page

New `web/play.html` and `web/play.tsx`, in the style of `web/board.html` and `web/board.tsx`; add the HTML file to `input` in `vite.config.ts`, and serve it at `/play` beside `/admin` and `/board`. Styles go in `web/style.css`, on a dark background like `body.tv`, for a phone.

- **Opening a link**: read `#join=<entryId>.<key>` and post it to sign-in. Remove it from the address bar with `history.replaceState` only once the server has answered (200, 401 or 409). If the post never got through (no answer, or a 5xx), keep it, say so and offer Try again. Listen for `hashchange` too: a second link opened in the same tab does not reload the page.
- **No link in the address**: go straight to polling `GET /api/play/state`: every 3 seconds while the page is visible, not at all while it is hidden, and at once when it becomes visible (`visibilitychange`). A hidden page that polled would keep the Cloud Run instance awake.

| Screen | When | Shows |
| --- | --- | --- |
| Dead link | sign-in answers 401 | "This link no longer works. See HQ." |
| Refused | 409 from any of the routes | The text in the answer |
| Signed out | the state answers 401 | "You're signed out. See HQ for a new link.", with everything else dropped |
| Is this you? | signed in, not joined | "Is this you?", the name, the photo or a "no photo" box, **Yes, that's me** and **This isn't me** |
| This isn't me | that button | A line telling them to show the GM. Nothing is sent |
| Joined | joined | The name, and that they are in. Ticket 03 replaces it with the game screen |

- Opening a link never claims by itself. Only the Yes button posts to `/api/play/join`.
- After Yes succeeds, keep the button disabled until a poll says `joined`: the live cache may be a moment behind, and "Is this you?" must not come back.
- Wording not given here is a draft in the Handler voice, for the user to review.

### Desk page (`RegistrationDesk` in `web/admin.tsx`)

- Where the Telegram join link shows, add a **No Telegram?** button. It shows the personal link's QR code instead, with a button back.
- For an entry with `portal: true`, show "Joined on the Portal" in place of "Joined as ...", with a **Show sign-in link** button that shows the same QR code.
- Ask for the image with a query value set once per press, for example `?t=<Date.now()>`: not once per render, or every poll fetches it again. Hide the Portal QR code when the entry changes and when it goes from joined to not joined or back, so one from before an Ask again is never left on screen.
- When the image fails to load, show the GM the route's `error` as the page's other notices are shown.

## Not in scope

- The game screen, showing messages, wake lock and "Connection lost": [ticket 03](03-game-screen.md).
- Show my code and scanning: tickets [04](04-show-my-code-and-links.md) and [05](05-scanning-on-the-portal.md).
- Roster rows and their Account column, the Ask again wording, whistle reminders: [ticket 06](06-admin-panel-portal.md).
- The runbook: [ticket 07](07-runbook-spec-and-checklist.md).
- Name search on the web, expiring links, passwords.

## Spec sections

In [spec.md](../spec.md): Personal link; Session; Joining; Messages (a new join); Identity and data (`portalKey`); Admin panel (`portal: true`); Photos (own entry).

## Acceptance

Route tests go in `src/web/app.test.ts`, whose stand-ins gain the new `Namelist` method and a `players` built on `decideClaim`, as in `src/bot/bot.test.ts`.

- [x] `portal-qr`: the PNG equals `qrPng` of the full link; a second request gives the same key; after Ask again it gives a different one. 401 without the passcode, 404, 409 and 503 as above, with no key made on a refusal. The response is `no-store`.
- [x] Emulator test: two `portalKey` calls at once on one entry return the same key.
- [x] Emulator test (`src/store/players.test.ts`): with older messages stored for `web-<entryId>`, a claim with `chatId: null` leaves only its reply; a second claim (`onRoster`) changes nothing; a Telegram claim writes no `portalMessages` document.
- [x] Engine test: Remove and Ask again both write `portalKey: null` with `claimedBy: null`.
- [x] Sign-in: the right key sets the cookie with every attribute above, `Secure` only behind `https`. A wrong key, an empty key on an entry whose `portalKey` is missing, null or `''`, an unknown entry and a body that is not JSON are each a 401 with no cookie and no flag.
- [x] Sign-in alone claims nothing: the entry is still unclaimed afterwards.
- [x] Join: the claim gets exactly `{ userId: 'web-<entryId>', chatId: null, telegramName: 'Portal', username: null }` and the session's own entry, whatever the body says; a second join is a 200.
- [x] Signing in again after joining makes no claim and no flag.
- [x] An entry held by a Telegram account: sign-in is a 409 with one flag and no cookie; for a session from before the claim, the state is a 409 without the name and the photo a 404.
- [x] After Ask again, the old cookie gets 401 from state, join and photo.
- [x] A state request and a sign-in made before `cache.ready` resolves, with the Namelist still empty, wait and are then accepted. A cookie with an empty key (`<entryId>.`) is a 401 on an entry with no key.
- [x] Photo: the player's own is served as `image/jpeg`; another entry's is a 404. Every `/api/play/*` response tested here, 401s included, is `no-store`.
- [x] With a `portalKey` on a claimed and on an unclaimed entry, neither key appears in the raw body of `/api/admin/state`, `/api/board`, `/api/play/state`, sign-in, join, Add entry, Edit name, Dismiss flag or Ask again. `portal: true` is on a Portal player's entry and absent from a Telegram player's.
- [x] Chrome, device mode, against a stand-in or the emulator with a throwaway bot token: open a link, see the address bar cleaned once the server answers, "Is this you?", Yes, the joined screen; a reload stays signed in; with the server stopped, the link stays in the address bar and Try again works once it is back; with another tab in front for 10 seconds, the Network panel shows no poll, and coming back polls at once; a dead link and a signed-out page say so.
- [x] Chrome, desk page: No Telegram? and back; "Joined on the Portal" within a few seconds of joining; Show sign-in link; without `PUBLIC_BASE_URL` the GM sees the reason.
- [x] CHANGELOG line under Unreleased, Added.
- [x] Existing tests still pass (`npm run build` and `npm test`).

## Comments

- 2026-12-29, built:
  - `src/store/namelist.ts`: `portalKey` on `Entry` and in the store, with `portalPlayerId` and `heldOnTelegram`, which the routes share. `src/engine/roster.ts` clears the key. `src/store/players.ts` stores a Portal claim's reply.
  - `src/web/app.ts`: `portal-qr`, `portal: true` in the admin state, and the four `/api/play/*` routes behind one session check. `src/main.ts` passes `players` and `publicBaseUrl`.
  - Added during the build, from a security review: the 1 KB body limit on `/api/play/*`, with a test. `/api/login` has the same gap and is left alone: a separate fix, awaiting the user.
  - `web/play.html`, `web/play.tsx`, `web/style.css`, and the desk page in `web/admin.tsx`. The shown QR code has a button to put it away, "Hide sign-in link" for a joined player.
  - Browser checks: headless Chrome at 360 px, driven by a script, against `createApp` on the Firestore emulator with a made-up bot username. The bot was not started, so no bot token was needed. No real phone or camera was used (ticket 08).
  - Drafts for the user to review: "One moment, 47.", "Your link didn't get through, 47. Check your signal.", "That didn't get through, 47. Try again.", "Wrong file, then. Show this screen to the GM, 47.", "You're in, 47. Keep this page open.", and the GM's 409 and 503 reasons on the desk page.
- 2026-12-29, after review:
  - `players.claim` takes the session's key and checks it against the entry in its transaction, so an old session cannot rejoin just after Ask again or Remove, while the live cache trails. A cleared or replaced key is `badEntry`, a 401, with nothing written.
  - Page: "This isn't me" has a **Go back** button (draft wording), and a photo that fails to load on "Is this you?" gives way to the "no photo" box. Desk: a slow Portal QR code failure no longer shows on the next entry opened.
  - Tests: `joined: false` with someone else on the Roster, and a `badEntry` join is a 401.
- 2026-12-29, after the final security review:
  - A phone that had opened another camper's link stayed signed in as them after they joined. Now the claim replaces `portalKey` in its transaction and the join's answer sets the cookie to the new key. Every other browser and the old QR code stop working, and the desk's Show sign-in link shows the new key. This changes "The same link signs them back in later" in the Goal. A second Yes (`onRoster`) changes nothing.
  - The page polls on through a 401 for 10 seconds after its own join, while the live cache catches up. If the join's answer is lost it says (draft): "You may be in, 47, but this phone missed the reply and is signed out. Ask the GM to show your sign-in link."
  - `/api/play/code` and `/api/play/scan` run one at a time for each player: a 429 meanwhile (draft: "One at a time, 47. Try again."), cleared when the request ends, failed or not.
