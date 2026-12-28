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

- [x] Test: a webhook call without the right secret header is rejected and no handler runs; with it, the update is handled.
- [x] Test: the transport setting picks webhook or polling; webhook mode registers the webhook at startup with the configured URL and secret.
- [x] The container builds locally and serves `/admin`, `/board` and the health route.

On the deployed service ([test-checklist.md](../test-checklist.md) section 5). Lines 63, 66 and 68 need only this ticket; lines 64, 65 and 67 need Rounds and the send queue, so run them once [Rotation driver](24-rotation-driver.md) (64), [Target re-send after a restart or failed send](39-target-resend-after-restart.md) (65) and [Set up and start a Deathmatch Round](23-start-deathmatch-round.md) (67) are done:

- [ ] Line 63: send Start to the bot after it has sat idle; the reply comes within a few seconds.
- [ ] Line 66: the instance count is exactly one (check in the console, and again during a Round).
- [ ] Line 68: open the admin panel on the HQ laptop; the passcode works on the real URL.
- [ ] Line 64: start a Round and touch nothing for 15 minutes; all three Rotations fire on time.
- [ ] Line 65 (with [Target re-send](39-target-resend-after-restart.md)): redeploy mid-Round; the next Rotation fires at the original time, no Target message is missed or doubled, the board reconnects by itself, all Kills are still there.
- [ ] Line 67: the burst script sends 50 messages and all arrive within a few seconds.
- [x] Free-tier finding and operator notes recorded on this ticket.

## Open questions

- **Admin 19, configuration names and Secret Manager** (build to the proposal): Cloud Run environment variables backed by Secret Manager; a git-ignored `.env` on localhost; keep `BOT_TOKEN`.
- **Admin 20, free tier** (build, and check the figures as part of this ticket): see item 7.
- **Bot 20, rate limits**: the burst script measures them; record the result on this ticket.

## Comments

Code half built (not deployed). `startTransport(bot, app, env)` in `src/bot/transport.ts`, called from `src/main.ts` before `serve`: `TRANSPORT=polling` (default) runs `bot.start()` as before; `TRANSPORT=webhook` mounts `POST /telegram` with grammY's `webhookCallback(bot, 'hono', { secretToken })` (wrong or missing `X-Telegram-Bot-Api-Secret-Token`: 401, no handler runs) and calls `setWebhook(PUBLIC_BASE_URL + '/telegram', { secret_token })`. Pending updates are kept (Telegram re-delivers after an outage). Without `PUBLIC_BASE_URL` the service still boots and logs "webhook not registered", so the first deploy can come up and give its URL. New settings `WEBHOOK_SECRET`, `PUBLIC_BASE_URL` in `.env.example`. `Dockerfile` (node:24-slim, `npm ci` + `npm run build` in a build stage; runtime has prod deps, `src/` and `dist/web/`, runs `node src/main.ts`, listens on Cloud Run's `PORT`); `.dockerignore` keeps `.env` out of the image. Burst script `scripts/burst.ts` (item 6) uses the real send queue; written and type-checked, never run. Tests: `src/bot/transport.test.ts`.

Item 4 (cookie on HTTPS): `secure` is set when `X-Forwarded-Proto` is `https`, which Cloud Run's front end sends. Read only, not checked on a real URL (line 68).

Container line not ticked: `docker build` here hung at resolving `node:24-slim` (the local Docker daemon could not pull from Docker Hub), so the image was never built. Checked instead: plain `node` (no tsx) imports `src/web/app.ts` from the repo root and serves `/admin`, `/board` (from `dist/web`) and `/health` with 200. To finish the line: `docker build -t night-game . && docker run --rm -p 8080:8080 -e PORT=8080 ...` (needs a Firestore emulator host for `/health`, and `TRANSPORT=webhook` without `PUBLIC_BASE_URL` so no real token polls; boot still calls `setMyCommands`, so use the real token only when no deployed service is live, or accept that one call failing with a fake token).

**Still for the user** (no cloud or Telegram call was made): the "For the human only" steps 1-7 via the runbook below; item 7 free-tier figures (not looked up); running the burst script (line 67); all "On the deployed service" lines.

### Runbook (run in order, from the repo root)

Placeholders: `PROJECT_ID`, service `night-game`, region `us-west1`, and `COMMIT`, the full ID of the commit to deploy.

Never deploy while a Round is running (operator notes).

```sh
# 0. On a Mac, in every new Terminal window: lets it accept the # notes after a command. Without it those commands fail.
setopt interactivecomments

# 1. Once per machine: log in and set defaults
gcloud auth login
gcloud config set project PROJECT_ID
gcloud config set run/region us-west1

# 2. APIs (billing must be linked to the project first)
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com firestore.googleapis.com

# 3. Firestore (default) database, Native mode, us-west1. The region cannot be changed later: check it.
gcloud firestore databases create --location=us-west1 --type=firestore-native

# 4. The three secrets. read -s keeps values out of shell history; paste, then Enter.
#    Enter this step one line at a time: pasted together, the first line would take the next one as the secret.
#    For the passcode, this prints a random one of 24 characters. Save it in a password manager, then paste it below.
#    Nothing limits guesses, so never use a short one or a word.
openssl rand -hex 12
read -rs V && printf '%s' "$V" | gcloud secrets create bot-token --data-file=- ; unset V
read -rs V && printf '%s' "$V" | gcloud secrets create admin-passcode --data-file=- ; unset V
openssl rand -hex 32 | tr -d '\n' | gcloud secrets create webhook-secret --data-file=-

# 5. Let the Cloud Run runtime account (Compute default) read the secrets and use Firestore
SA="$(gcloud projects describe PROJECT_ID --format='value(projectNumber)')-compute@developer.gserviceaccount.com"
for s in bot-token admin-passcode webhook-secret; do
  gcloud secrets add-iam-policy-binding "$s" --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor
done
gcloud projects add-iam-policy-binding PROJECT_ID --member="serviceAccount:$SA" --role=roles/datastore.user
#    Newer Google Cloud organisations also need this one, or the build in step 6 fails with a permission error. Wait two minutes after it.
gcloud projects add-iam-policy-binding PROJECT_ID --member="serviceAccount:$SA" --role=roles/run.builder

# 6. First deploy.
# 6a. Get a clean copy of the code. A deploy uploads the folder as it is, unsaved work and all, so never deploy from the folder
#     you work in. CI runs only on pushes to night-game-build and on pull requests: pick a commit it has passed.
gh run list --commit COMMIT        # must show CI, completed, success (or look on GitHub, under Actions)
git fetch origin
git worktree add --detach ../night-game-deploy COMMIT
cd ../night-game-deploy
git status --short                 # must print nothing
# 6b. Deploy: builds the Dockerfile with Cloud Build (accept the prompt to create the Artifact Registry repo).
#     One instance, always on, CPU always allocated (the Rotation clock runs with no request in flight).
gcloud run deploy night-game --source . --region us-west1 --allow-unauthenticated \
  --min 1 --max 1 --no-cpu-throttling \
  --set-env-vars TRANSPORT=webhook,FIRESTORE_PROJECT_ID=PROJECT_ID \
  --set-secrets BOT_TOKEN=bot-token:latest,ADMIN_PASSCODE=admin-passcode:latest,WEBHOOK_SECRET=webhook-secret:latest
# 6c. Go back to your own folder and remove the copy.
cd - && git worktree remove ../night-game-deploy

# 7. Set the public base URL (only known after the first deploy); this rolls a new revision that registers the webhook.
#    It also makes every Portal link: without it nobody can join on the Portal.
URL="$(gcloud run services describe night-game --region us-west1 --format='value(status.url)')"
gcloud run services update night-game --region us-west1 --update-env-vars PUBLIC_BASE_URL="$URL"
gcloud run services logs read night-game --region us-west1 --limit 30   # expect "Bot webhook registered at .../telegram"

# Later code changes: same command, keeps env, secrets and scaling. Do 6a before it (a clean copy of a commit that passed CI) and 6c after it.
gcloud run deploy night-game --source . --region us-west1

# Once only, if the service was first deployed with the old flags --min-instances and --max-instances: move both limits to the service.
# Left in place, an old minimum of 1 can keep the service running, and costing money, after --min 0.
gcloud run services update night-game --region us-west1 --min 0 --max 1 --min-instances default --max-instances default

# Scale to zero outside the night and test runs. NEVER during a Round: the clock only runs while the instance is up.
gcloud run services update night-game --region us-west1 --min 0
# Back to one always-on instance before a test run or the night
gcloud run services update night-game --region us-west1 --min 1

# Burst test (line 79 of the checklist): from a laptop, in your own folder. Only sends, so it does not steal the webhook.
# The chat IDs: Firestore console, players collection, the ID of each test account's document (its telegramName says whose it is).
# Check each one: a wrong one sends the messages to a real player.
# The empty FIRESTORE_EMULATOR_HOST= is needed: .env usually points at the practice database, and this turns that off.
FIRESTORE_EMULATOR_HOST= BURST_CHAT_IDS=111111,222222 node --env-file=.env scripts/burst.ts
```

### Operator notes

- Do not run a localhost copy against the real bot token on the night or during a deployed test: polling takes the bot away from the deployed service until the next deploy or restart re-registers the webhook. After any local run with the real token, restart or redeploy the Cloud Run service (`gcloud run services update night-game --region us-west1 --update-env-vars RESTART=$(date +%s)` rolls a new revision).
- **Do not redeploy during a Round**, and do not run any command that makes a new revision: a deploy, step 7, the `RESTART` command above, or a rollback. Two copies overlap for a while, and players can miss a Target. Wait for Confirm result. The exceptions are a service that is already broken, and the redeploy test on line 77 of the checklist, with test accounts only. `--min` and `--max` make no new revision, but never set `--min 0` during a Round.
- Check the instance count is one before and during a Round (console: Cloud Run, night-game, Metrics, Instance count). Google can briefly run a second one, for example around a deploy, during maintenance or when many requests come at once. It should go away by itself, usually within 15 minutes. If it stays, check that the maximum is 1.
- **A wrong bot token or webhook secret does not stop the service**: it starts, and the panel and board look healthy. After every deploy or changed secret, send `/start` to the bot from an account that is not on the Roster, and read the logs (the last command of step 7, or console: Cloud Run, night-game, Logs):

  | In the logs, or on the phone | Meaning |
  | --- | --- |
  | `Bot webhook registered at .../telegram`, and the bot answers | Good |
  | `getMe failed` and `setWebhook failed`, with 401 or 404. The desk page says "The bot is not connected yet. Try again in a minute." | The bot token is wrong |
  | `setWebhook failed` with 400 | Telegram refused the webhook secret or the address. The secret may hold only letters, digits, `_` and `-` |
  | Requests to `/telegram` answered 401 | The webhook secret Telegram has is not the service's. Restart the service with the `RESTART` command above, and look for `Bot webhook registered` |
  | The webhook is registered, but a join link opens another bot | The token belongs to that other bot |

- **Changing the passcode** (it leaked, it is short, or a GM leaves), with no Round running. It signs every GM out, so tell them first.

  ```sh
  openssl rand -hex 12        # prints a new one; save it in a password manager, then paste it at the next command
  read -rs V && printf '%s' "$V" | gcloud secrets versions add admin-passcode --data-file=- ; unset V
  # The running service keeps the old passcode until a new revision starts:
  gcloud run services update night-game --region us-west1 --update-env-vars RESTART=$(date +%s)
  ```

  Then check that the new passcode opens the panel and the old one does not. A wrong bot token or webhook secret is replaced the same way, with `bot-token` or `webhook-secret` in place of `admin-passcode`.
- The public base URL is only known after the first deploy: deploy once, set the URL (step 7), which deploys again.
- Players without Telegram: see [Portal](#portal) at the end of this ticket.

Fix pass (webhook): grammY rethrows handler errors in webhook mode (`bot.catch` does not apply), so Hono answered 500 and Telegram re-sent the update; and the default `onTimeout: 'throw'` failed any handler past 10 s. Now `webhookCallback(..., { secretToken, onTimeout: 'return' })` and the route catches a handler error, logs it and answers 200; a wrong secret still gets 401. A `setWebhook` failure at boot is logged instead of crashing (the last registered webhook stays). `scripts/burst.ts` messages now carry `targetRotation: 0` so the burst exercises the Target path (still never run). Tests in `src/bot/transport.test.ts`.

2026-12-08: scope change from [48](48-registration-day-and-after-camp.md): deploy before registration day (day 1), maximum one instance, may scale to zero until the night; 48 appends the registration-day and after-camp (photo deletion) steps to the runbook here. [42](42-test-checklist-namelist-and-photos.md) changes section 5 (burst of Target photos by `file_id`, desk page over mobile data) and shifts line numbers; [47](47-target-photos-and-kill-split.md) touches `scripts/burst.ts`.

2026-12-08: checklist line numbers after [42](42-test-checklist-namelist-and-photos.md): 63 → 72, 64 → 73, 65 → 74, 66 → 75, 67 → 76 (now a burst of Target photos sent by `file_id`), 68 → 77. New line 78: the desk page takes and saves a photo on a phone over mobile data. (2026-12-29, the lines have moved again. From the numbers in this ticket's body: 63 → 75, 64 → 76, 65 → 77, 66 → 78, 67 → 79, 68 → 80; the desk page is line 81.)

2026-12-08: runbook additions from [48](48-registration-day-and-after-camp.md). Written by a coding agent that ran none of them and ran no `gcloud` command at all: every command below is unverified, including whether its flags exist in your installed `gcloud` version (`gcloud components update` first, and `gcloud <command> --help` if one is refused). The console route next to each is the fallback.

### Registration-day deploy (before day 1)

Same runbook as above, with one change: the service may scale to zero until the night, the maximum stays one.

```sh
# Steps 1-7 above, but in step 6 deploy with --min 0 instead of 1 (keep --max 1 and --no-cpu-throttling).
# Or, if the service was already deployed with minimum 1, drop it to zero (no Round is running):
gcloud run services update night-game --region us-west1 --min 0

# Check: maximum one, minimum zero. Look for the line "Scaling: Auto (Min: 0, Max: 1)"; with no minimum it may show only the maximum.
gcloud run services describe night-game --region us-west1
```

Console fallback for both: Cloud Run, night-game, Scaling tab, Service scaling: minimum 0, maximum 1, then save. Do not use Revision scaling, which Google offers only on services that already had it.

Which minimum applies when:

| When | Minimum | Why |
| --- | --- | --- |
| Deploy before registration day, registration day itself, the days between | 0 | No Round runs. A desk page load or a webhook call (a player tapping Start) wakes the instance; the first reply after idle can take a few seconds. |
| A test Round (ticket 48's photo Target check, a deployed rehearsal) | 1, then back to 0 after the Round ends | The Rotation clock only runs while the instance is up. |
| Before the night, until after the last Round | 1 | Same. Use the "Back to one" command above, then check the instance count is one (operator notes). |

Never flip to 0 while a Round is in play or paused.

On the day: log in at `<PUBLIC_BASE_URL>/admin` with the passcode on each desk phone, then open the Registration desk page (the "Open the Registration desk" link, or `<PUBLIC_BASE_URL>/admin#desk`). The join link QR needs the bot's username, which the service fetches at boot; if the desk shows no QR (503), send the bot any message to wake it and retry. **No Telegram?** needs `PUBLIC_BASE_URL` in the same way: without it the desk shows "Portal links are off: PUBLIC_BASE_URL is not set on the service." (503). Do step 7.

Before the night, with minimum 1: the burst test (checklist line 79) can carry a Target photo. From a laptop, with Firestore credentials for the project (unverified: `gcloud auth application-default login`):

```sh
FIRESTORE_EMULATOR_HOST= BURST_CHAT_IDS=111111,222222 BURST_ENTRY_ID=<a test entry with a photo> FIRESTORE_PROJECT_ID=PROJECT_ID node --env-file=.env scripts/burst.ts
```

The entry ID is the last part of `#desk/<entryId>` when that entry is open on the desk page. With Firestore open the script may need Ctrl-C to exit after the summary line.

### After camp (within one week of the night)

Deletes the campers' photos, names, Telegram accounts, Portal messages and personal links, and the results. Telegram's own copies in players' chats cannot be deleted (spec, Photos and privacy). Do it after the last Round is confirmed and nothing more from the database is wanted. Write down any results you want to keep first, by hand from the panel. Then do the steps in order.

First, in the Terminal window you will use:

```sh
setopt interactivecomments             # on a Mac: accepts the # notes below
gcloud config get-value project
```

Must print the game's project. If anything else uses that project, stop and ask.

**1. Close the pages and stop the service.** Close every panel, board and Portal page. Then delete the service: a running copy still holds the names in memory. It can be deployed again from this runbook.

```sh
gcloud run services delete night-game --region us-west1
```

Console fallback: Cloud Run, tick night-game, Delete.

**2. Delete the whole database.** Not only the photos and names: the Deathmatch results under `rounds` hold players' names too.

```sh
gcloud firestore databases delete --database='(default)'
gcloud firestore databases list        # (default) must be gone
```

Console fallback: Firestore, Databases, the (default) row's menu (View more), Delete; type the database ID to confirm. If it says delete protection is on, run `gcloud firestore databases update --database='(default)' --no-delete-protection` and try again.

Only if the database cannot be deleted, delete every collection in it, photos first. The personal links' keys go with `namelist`:

```sh
# Each starts a long-running delete and asks for confirmation. Database (default).
gcloud firestore bulk-delete --collection-ids=photos
gcloud firestore bulk-delete --collection-ids=namelist,players,portalMessages,rounds,participants,deaths,codes,config
gcloud firestore operations list   # wait until each bulk delete shows done
```

Console fallback for this: Firestore, Databases, (default), Firestore Studio (or Data): on the `photos` collection open its menu and choose Delete collection, then the same for `namelist`, `players`, `portalMessages`, `rounds`, `codes` and `config`. Menu names may differ from these.

**3. Delete the logs.** An error in them can hold a player's name or message. Google keeps them for 30 days if nobody deletes them.

```sh
gcloud logging logs list               # the names to delete are the ones with run.googleapis.com in them
gcloud logging logs delete run.googleapis.com/stdout
gcloud logging logs delete run.googleapis.com/stderr
gcloud logging logs delete run.googleapis.com/requests
```

"Not found" means there was no such log. Logs named `cloudaudit` cannot be deleted; they record what the project's owner did, not the game.

**4. Clear the GMs' phones and laptops.** A browser that opened the panel keeps the campers' photos for up to a year. On each one, delete the browser's data for the service's address, or all of its cached images and files:

- iPhone, Safari: Settings, Apps, Safari, Advanced, Website Data, find the address, delete it.
- Chrome: Settings, Privacy and security, Delete browsing data, "Cached images and files", for all time.

Also delete campers' photos from the phones' own photo libraries (and Recently Deleted), and every copy of the sign-up CSV and the paper death log. Menu names may differ.

**5. Check and record.** In the Firestore console the database is gone. If you deleted collections instead, `photos` and `portalMessages` are both empty, and so are the others. Write the date on ticket 48.

2026-12-08: container line ticked, in the devcontainer. `docker build -t night-game .` succeeded (431 MB). Run on the `night-game_default` network next to the emulator with `PORT=8080`, `TRANSPORT=webhook`, no `PUBLIC_BASE_URL` and a fake bot token: `/health` 200 `{"ok":true}`, `/admin` and `/board` 200 with their `/assets/*` files 200, process runs as `node`. Not shown by this run: the 401 on a wrong webhook secret (grammY calls `getMe` before the secret check, and the fake token fails it, so the route answered 200 without running a handler; the 401 is covered by `src/bot/transport.test.ts`).

2026-12-08: free-tier finding (item 7). Looked up by a research subagent from Google's pricing pages, fetched 2026-12-08; usage figures are estimates, nothing was measured.

| Item | Free tier (source) | Estimated usage | Fits |
| --- | --- | --- | --- |
| Cloud Run CPU, instance-based billing (`--no-cpu-throttling`) | 240,000 vCPU-s a month per billing account, about 66.7 instance-hours at 1 vCPU; us-west1 is Tier 1 ([run/pricing](https://cloud.google.com/run/pricing)) | about 26 h a month: night 6 h, three 2 h tests, registration day 4 h, wake-ups | yes |
| Cloud Run memory | 450,000 GiB-s a month (same page) | about 46,800 GiB-s at 512 MiB | yes |
| Cloud Run outbound data | 1 GiB a month free, North America only, then about $0.12/GiB (same page; [vpc/network-pricing](https://cloud.google.com/vpc/network-pricing)) | 1 to 4 GiB: the board and panel polls resend full JSON every 3 s | slightly over, under about $0.40 |
| Firestore reads | 50,000 a day, then $0.03 per 100,000 in us-west1 ([firestore/pricing](https://cloud.google.com/firestore/pricing), [quotas](https://firebase.google.com/docs/firestore/quotas)) | 40k to 130k on the night: polls cost none (cache), but each command re-reads the whole Game in its transaction, 100 to 200 documents | may go over by about $0.03 |
| Firestore writes | 20,000 a day | about 5,000 on the night | yes |
| Firestore storage | 1 GiB; documents up to 1 MiB | about 5 MB of photos | yes |
| Cloud Build | 2,500 build-minutes a month ([build/pricing](https://cloud.google.com/build/pricing)) | 30 to 120 minutes | yes |
| Artifact Registry | 0.5 GiB-month, then about $0.10 per GiB-month ([artifact-registry/pricing](https://cloud.google.com/artifact-registry/pricing)) | 1 to 3 GiB once old images pile up | slightly over, under about $0.30 a month |
| Secret Manager | 6 active versions, 10,000 accesses a month ([secret-manager/pricing](https://cloud.google.com/secret-manager/pricing)) | 3 versions, a few hundred accesses | yes |

Conclusion: inside the free tier or about $0 to $1 in total, provided minimum instances go back to 0 after each use. The cost risk is an instance that never stops: about $1.64 a day once the free hours are used (about 2.8 days), about $45 for a whole month. Two causes: forgetting to set minimum instances back to 0, and a board or admin tab left open, whose 3-second polls keep the instance alive even at minimum 0 (with instance-based billing an instance is billed until 15 minutes after its last request, [billing settings](https://docs.cloud.google.com/run/docs/configuring/billing-settings)). Operator note to add to the above: close every board and admin tab after a test or the night. The free tier is shared across the billing account.

Not confirmed: that the database created by the runbook is Standard edition (the pricing page covers only that); that `--source` builds run on the free-tier machine type; the outbound rate for us-west1 and for users outside North America.

2026-12-08: runbook commands checked against `gcloud` 594.0.1 (the emulator container's copy), by `--help` only: nothing was run against a project and no login was made. Every command in the runbook, the registration-day addition and the after-camp addition exists, with every flag used: `run deploy` (`--source`, `--allow-unauthenticated`, `--min-instances`, `--max-instances`, `--no-cpu-throttling`, `--set-env-vars`, `--set-secrets`), `run services update` (`--min-instances`, `--update-env-vars`), `run services describe`, `run services logs read --limit`, `firestore databases create --location --type=firestore-native` (the edition defaults to standard, the one the free-tier figures cover), `firestore bulk-delete --collection-ids`, `firestore operations list`, `firestore databases delete --database`, `secrets create --data-file`, `secrets add-iam-policy-binding`, `projects describe`, `projects add-iam-policy-binding`, `services enable`, `auth login`, `auth application-default login`. Still unverified: what each does on a real project, and the console menu names.

One note on the after-camp step: `--collection-ids` takes collection group IDs, so `photos`, `namelist` and `players` are deleted wherever collections of those names sit. The Rounds' subcollections (`participants`, `deaths`) are not touched by those two commands; they hold Telegram user IDs, not names or photos. Delete the whole database if those should go too. (Corrected 2026-12-29: the `rounds` documents themselves hold players' names, in the Deathmatch result. After camp now deletes the whole database.)

2026-12-29: runbook corrected in place after the deploy review, and the Portal added ([web-portal ticket 07](../../web-portal/issues/07-runbook-spec-and-checklist.md), whose Comments list what changed and how each command was checked). Nothing was run against a project. The older comments above that name `--min-instances` and `--max-instances` are history: use `--min` and `--max`.

### Portal

For players without Telegram. The rules are in [the Portal spec](../../web-portal/spec.md).

**1. Joining a camper without Telegram**

1. On the Registration desk page find their entry and take their photo, as for anyone.
2. If you see **Show join link**, press it first. Then press **No Telegram?**. Another QR code shows. (**Back to the Telegram link** goes back.)
3. They scan it with the **phone's own camera app** and tap the link. Not another QR app, and not a private window: later scans must open in the same browser.
4. Their phone asks "Is this you?" with their name and photo. They tap **Yes, that's me**. If they tap **This isn't me**, find the right entry and start again. If the phone says "You may be in, 47, but this phone missed the reply and is signed out. Ask the GM to show your sign-in link.", press **Show sign-in link** on the desk page and have them scan that.
5. The desk page says "Joined on the Portal". If it says so but their phone says "You're signed out. See HQ for a new link." or "This link no longer works. See HQ.", and it did not say "You may be in, 47", another phone joined as them: press **Ask again** on the player's row, then show a new QR code from step 2.
6. Tell them: keep this page open, and look at it at every Rotation. The phone will not buzz.

The QR code is a key: whoever scans it plays as that camper. Show it only to them, and do not photograph or send it. It works for joining only once: when they have joined, it is replaced, and any other phone that opened it is signed out.

They lost the page, or changed phone: open their entry on the desk page and press **Show sign-in link**. They scan it the same way and are back as the same player, with the same Kills. The QR code they joined with never signs them back in.

**2. Changing between Telegram and the Portal**

Between Rounds: press **Ask again** on the player's row, then open their entry on the desk page and show them the other QR code. If you see **Show join link**, press it first. For the Portal, then press **No Telegram?**.

In the middle of a Round it also works, but they lose their place, come back as a late joiner, and start from zero Kills. In Battle Royale they are out until the next Round.

**3. Whistle**

The whistle means **"stop and look at your phone"**. Portal phones do not buzz, so whistle for:

| When | Who whistles |
| --- | --- |
| A Pause | The GM who presses Pause. The panel reminds you beside the button |
| A Zone warning, and a Zone closing | A GM watching the TV board |
| The Safe period | A GM watching the TV board |
| The Final arena | A GM watching the TV board |
| The end of play | A GM watching the TV board, or the one who presses End Round now |

A Broadcast does not buzz Portal phones either. The panel reminds you before you send it.

> **TO FILL IN before the night. Signals the GMs agreed (how many blasts, who has a whistle):** ______________________________

**4. When something is down**

- **Telegram is down, the service is up**: Portal players play on. A code for a Hitman who is on Telegram cannot be scanned: take that death to HQ.
- **The service is down**: the same as without the Portal (night-game spec, Service outage procedure). Paper log at HQ, and the whistle.

**5. What goes to HQ entry**

The dead player walks to HQ and a GM enters the death, as always. On the Portal that is:

- the Hitman's phone says "This browser isn't signed in. If they're your Target, take them to HQ." Nothing was recorded. Give the Hitman their sign-in link again too;
- it says "That scan didn't get through" and **Try again** does not help;
- the camera app opens a different browser from the one they joined in. Every scan will fail there: make that browser the phone's default, or use HQ entry all night, or join on Telegram.

Phones that ticket 08 finds cannot scan (write them here): ______________________________

**6. Rollback**, not during a Round unless play is already broken:

- Console: Cloud Run, night-game, Revision history tab, Manage traffic, send all traffic to the previous revision. (Or `gcloud run services update-traffic night-game --region us-west1 --to-revisions=REVISION=100`, with a name from `gcloud run revisions list --service night-game --region us-west1`.)
- The Portal page is gone until the fix is deployed. After deploying the fix, run `gcloud run services update-traffic night-game --region us-west1 --to-latest`, or the old revision may go on serving.
