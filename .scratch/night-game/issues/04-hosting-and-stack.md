# Hosting and stack

Type: grilling
Status: resolved

## Question

Where does the system run on the night and on what stack? Known so far: Python or TypeScript are both acceptable, Google Cloud is available, 30 to 50 players and 10 to 20 GMs, every player has a phone with Telegram and a browser. Decide language, datastore, how the TV board gets live updates, and whether venue internet is a dependency.

## Answer

Technical choices, not game rules, so not waiting on the planning committee.

1. **Internet is a hard dependency**: the system is cloud-hosted, because players' phones need Telegram whatever we host. HQ's laptops fall back to a phone hotspot. What happens when the connection or the service drops mid-Round is [Outage recovery](10-outage-recovery.md).
2. **One service**: the bot, the admin panel and the TV board are one TypeScript process on Google Cloud Run, pinned to exactly one instance so the Rotation clock runs in-process. The same process runs on localhost for development.
3. **Builder**: AI builds it. It is deployed and rehearsed before the night.
4. **Web pages**: a React app (Vite build) whose static files are served by the same process, so there is still one deployable. The pages should look good, not bare. Suggested libraries: grammY for the bot, Hono for the web server.
5. **TV board**: a normal web page open on a laptop plugged into the TV. It re-fetches every few seconds and counts the Rotation timer down in the browser from a server-given end time. No WebSockets: they cost the same and Cloud Run cuts connections at 60 minutes.
6. **Datastore**: Firestore, with the Firestore emulator on localhost (needs Java).
7. **Photos**: one private Cloud Storage bucket, served through the app. A local folder stands in on localhost.
8. **One bot token**: webhook on Cloud Run, long polling on localhost. Running localhost takes the bot away from the deployed service until the next deploy or restart re-registers the webhook, so nobody runs localhost during a rehearsal or the night.
9. **Always-on only when needed**: the instance is pinned always-on for rehearsals and the night, and scales to zero otherwise. Expected to stay inside the free tier; the current free-tier figures were not checked.
10. **Region**: `us-west1` for now, for the service, Firestore and the bucket. The Firestore location cannot be changed after creation, so settle the region before the real database is created.

## Comments

2026-11-29: [Join flow](09-join-flow.md) dropped the photo for now: the Roster is name and Telegram link only.
