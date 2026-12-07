# Deploy to Cloud Run with webhook, secrets and one always-on instance

Type: task
Status: open
Blocked by: 18

## Goal

The same service runs on Google Cloud Run in `us-west1` with exactly one always-on instance and CPU always allocated, the bot on a webhook, secrets in Secret Manager, and Firestore in `us-west1`. Localhost keeps running on long polling and the emulator.

## Scope

Vocabulary is in [GLOSSARY.md](../../../GLOSSARY.md); the rules are in [spec.md](../spec.md).

**Conventions this ticket relies on** (from the ticket plan): one TypeScript Node process (Hono web server, grammY bot, the Vite-built React app served as static files by the same process); configuration from a git-ignored `.env` on localhost, which already holds `BOT_TOKEN` (keep that name). [Walking skeleton](18-walking-skeleton.md) defines the settings for bot token, admin passcode, transport and Firestore project or emulator host; this ticket adds the webhook secret and the public base URL.

### For the coding agent

1. **Container**: a build that compiles the TypeScript service and the Vite static files into one image, and starts the one process. Listen on the port Cloud Run gives in `PORT`.
2. **Transport switch** (spec, Architecture, Bot transport): the transport setting picks webhook (Cloud Run) or polling (localhost).
   - Webhook: at startup the service registers its webhook with Telegram at the public base URL, passing the webhook secret. Every incoming webhook call is checked against the secret (Telegram sends it in the `X-Telegram-Bot-Api-Secret-Token` header); a call without the right secret is rejected and not handled.
   - Polling on localhost is unchanged.
3. **Configuration**: add the webhook secret and public base URL settings. On Cloud Run the Firestore client uses the project's default credentials; on localhost it uses the emulator host. Secrets reach Cloud Run as environment variables backed by Secret Manager; none is committed.
4. **Admin session on HTTPS**: check the passcode cookie from [Walking skeleton](18-walking-skeleton.md) works on the real `https://` URL (cookie flags suit HTTPS).
5. **Deploy commands**, written as a short script or documented commands in the repo, that the human runs:
   - deploy to Cloud Run in `us-west1` with minimum instances 1, maximum instances 1, and CPU always allocated (no CPU throttling between requests, since the Rotation clock runs with no request in flight);
   - flip to scale-to-zero outside the night and test runs (minimum instances 0), and back to 1. Note next to the command: never flip to 0 during a Round, because the clock only runs while the instance is up;
   - wire the three secrets from Secret Manager into the service's environment.
6. **Burst test script**: pushes 50 messages through the real send queue (`src/bot/sendQueue.ts`, built in [Set up and start a Deathmatch Round](23-start-deathmatch-round.md)) to test accounts and reports when each arrived, or how long the 50 took to be accepted. If that ticket is not done yet, leave this item open and finish it once the queue exists.
7. **Free-tier check**: look up the current Cloud Run and Firestore free-tier figures and compare them with one always-on instance with CPU always allocated for the night and test runs, plus the board and panels polling every 3 seconds (reads are served from the in-memory cache, [TV board](25-tv-board.md)). Record the figures, their source and date, and the conclusion in a comment on this ticket.
8. **Operator notes** in a comment on this ticket:
   - Do not run a localhost copy against the real bot token on the night or during a deployed test: polling takes the bot away from the deployed service until the next deploy or restart re-registers the webhook. After any local run with the real token, restart or redeploy the Cloud Run service.
   - Check the instance count is one before and during a Round.
   - The public base URL is only known after the first deploy: deploy once, set the URL, deploy again.

### For the human only

These need the account owner's Google login, billing and secret values; a coding agent cannot do them.

1. Create or choose a Google Cloud project and link a billing account (Cloud Run needs one, even inside the free tier).
2. Install `gcloud`, log in, and set the project.
3. Enable the APIs the deploy script names (Cloud Run, the build and registry services it uses, Secret Manager, Firestore).
4. **Create the Firestore database in `us-west1`** (Native mode). Check the region before confirming: it cannot be changed later.
5. Create the three secrets in Secret Manager: the bot token (the existing one), the admin passcode (choose the night's passcode), and a webhook secret (a random string of letters, digits, `_` and `-`). Give the Cloud Run service account access to them and to Firestore.
6. Run the deploy, set the public base URL from the first deploy, and deploy again.
7. Stop any localhost copy using the real token, then run the acceptance lines below on the deployed service.

## Not in scope

- The full rehearsal run: [Run the dev rehearsal checklist end to end (manual)](41-local-rehearsal.md), which re-runs these lines with the rest.
- The re-send logic that makes a redeploy safe: [Target re-send after a restart or failed send](39-target-resend-after-restart.md).
- A custom domain, CI pipeline or second environment: not in the spec.

## Spec sections

In [spec.md](../spec.md):

- Architecture: One service; Bot transport; Datastore; Configuration and secrets
- Operations on the night: Hard dependencies; Deployment
- Telegram platform constraints: One bot token, one receiver; Bursts
- Open questions: Telegram bot 20; Admin panel, TV board, architecture and operations 19, 20

## Acceptance

Automated:

- [ ] Test: a webhook call without the right secret header is rejected and no handler runs; with it, the update is handled.
- [ ] Test: the transport setting picks webhook or polling; webhook mode registers the webhook at startup with the configured URL and secret.
- [ ] The container builds locally and serves `/admin`, `/board` and the health route.

On the deployed service ([test-checklist.md](../test-checklist.md) section 5). Lines 63, 66 and 68 need only this ticket; lines 64, 65 and 67 need Rounds and the send queue, so run them once [Rotation driver](24-rotation-driver.md) (64), [Target re-send after a restart or failed send](39-target-resend-after-restart.md) (65) and [Set up and start a Deathmatch Round](23-start-deathmatch-round.md) (67) are done:

- [ ] Line 63: send Start to the bot after it has sat idle; the reply comes within a few seconds.
- [ ] Line 66: the instance count is exactly one (check in the console, and again during a Round).
- [ ] Line 68: open the admin panel on the HQ laptop; the passcode works on the real URL.
- [ ] Line 64: start a Round and touch nothing for 15 minutes; all three Rotations fire on time.
- [ ] Line 65 (with [Target re-send](39-target-resend-after-restart.md)): redeploy mid-Round; the next Rotation fires at the original time, no Target message is missed or doubled, the board reconnects by itself, all Kills are still there.
- [ ] Line 67: the burst script sends 50 messages and all arrive within a few seconds.
- [ ] Free-tier finding and operator notes recorded on this ticket.

## Open questions

- **Admin 19, configuration names and Secret Manager** (build to the proposal): Cloud Run environment variables backed by Secret Manager; a git-ignored `.env` on localhost; keep `BOT_TOKEN`.
- **Admin 20, free tier** (build, and check the figures as part of this ticket): see item 7.
- **Bot 20, rate limits**: the burst script measures them; record the result on this ticket.
