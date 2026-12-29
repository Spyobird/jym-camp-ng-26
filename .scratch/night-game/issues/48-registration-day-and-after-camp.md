# Registration day and after camp (manual)

Type: task
Status: open
Blocked by: 40, 42, 43, 44, 45, 46, 47

## Goal

Manual (HITL). The service is deployed and checked on real phones before registration day; the desk runs on day 1; the stored photos are deleted within one week of the night. Most of this needs the account owner, real phones and the camp organisers. A coding agent does only the runbook part below.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md). This ticket stays open until after camp.

### For the coding agent

Append two runbook additions under `## Comments` on [Deploy to Cloud Run](40-cloud-run-deploy.md), next to its runbook. Do not edit its body, and do not run any of it.

1. **Registration-day deploy**: deploy before registration day with `--max-instances 1` and `--min-instances 0` (the service may scale to zero until the night; the desk page or a webhook call wakes it). Before the night, `--min-instances 1`. The existing scale commands cover both; say which applies when.
2. **After camp**: delete the `photos` collection, then `namelist` and `players`, or delete the whole database if nothing in it is kept. Write the commands (for example `gcloud firestore bulk-delete --collection-ids=photos`, or `gcloud firestore databases delete`), note that the agent did not check they exist in the installed `gcloud` version, and give the console route as the fallback. End with: check in the Firestore console that `photos` is empty.

### For the human only

**Before registration day**
1. Confirm with the camp organisers that the sign-up consent covers taking, storing, showing and sending campers' photos as in the spec's Photos and privacy, including Telegram's copies that cannot be deleted. Record who confirmed and when in a comment here. If they do not confirm, stop: do not photograph campers.
2. Get the sign-up export as a CSV with a `name` column. Import it on the admin panel and read the skipped list: add true duplicates (two people, one name) by hand with a distinguishing name.
3. Deploy per [Deploy to Cloud Run](40-cloud-run-deploy.md) and the registration-day runbook addition. Check the instance maximum is one.
4. On the deployed service, run the desk on real phones over mobile data, an iPhone and an Android: Take photo with the camera and from the library; the saved photo is upright and small. Scan the join link QR with a second phone and tap Start; the desk shows "Joined as". These are checklist section 2's photo and join-link lines and section 5's desk line.
5. Photo Targets on real phones: start a short test Round with test accounts; a Target message arrives with the photo; with the phone locked, neither the name nor the photo shows on the lock screen (checklist section 1). If the photo shows, raise it: the fallback is `has_spoiler` (a new ticket).
6. End the test Round and delete the test accounts' entries' claims (Remove) before day 1. Test entries stay harmless if unclaimed.

**Registration day**
7. Desk phones open on the Registration desk page. For each person: find, photograph, save, have them scan the join link and tap Start, check "Joined as". Not on the Namelist: Add entry first. No phone or Telegram: take the photo anyway.
8. If the service or the desk's internet is down: photograph with the phone's camera app in queue order and write the names down in the same order; upload each from the library on the desk page later.

**After camp** (within one week of the night)
9. Run the after-camp runbook step. Check `photos` is empty in the Firestore console. Record the date in a comment here.

## Not in scope

- The rest of the dev rehearsal: [Run the dev rehearsal checklist end to end (manual)](41-local-rehearsal.md).
- Deleting photos from Telegram chats: not possible after 48 hours; not decided (spec Open questions, Namelist and photos 12).

## Spec sections

In [spec.md](../spec.md):
- Overview (registration day)
- Architecture: One service (deployed from registration day, may scale to zero until the night)
- Operations on the night: Hard dependencies; Deployment; Before camp; Registration day; Photos and privacy
- Testing and rehearsal: Local dev rehearsal items 1, 2 and 5; Untested before the night

## Acceptance

- [x] Runbook additions appended to ticket 40 (coding agent).
- [ ] Consent confirmed by the organisers, recorded here with who and when.
- [ ] Sign-ups imported; skipped list handled.
- [ ] Deployed before registration day; instance maximum one.
- [ ] Desk checked on an iPhone and an Android over mobile data: camera, library, upright and small, join link claimed.
- [ ] Photo Target received on a real phone; lock-screen result recorded.
- [ ] Registration day run.
- [ ] Photos deleted within one week of the night; `photos` checked empty; date recorded.

## Open questions

- **Consent** (spec Open questions, Namelist and photos 1): blocks registration day (step 7) and any photo of a camper. Does not block the runbook part or the test-account checks.
- **Registration-day instance** (Namelist and photos 11): does not block; build the spec's default (maximum one, may scale to zero until the night).
- **Deleting photos after camp** (Namelist and photos 12): does not block; by hand within one week, unless the organisers set another deadline.
- **Who may see photos** (Namelist and photos 13): does not block; anyone with the passcode.

## Comments

2026-12-08: Agent part done. Appended to [Deploy to Cloud Run](40-cloud-run-deploy.md)'s `## Comments`, after its runbook: "Registration-day deploy" (deploy with minimum 0, maximum 1; a table of which minimum applies when: 0 until the night, 1 for a test Round and from before the night; the desk URL `/admin#desk`; the burst with `BURST_ENTRY_ID`) and "After camp" (`gcloud firestore bulk-delete` of `photos`, then `namelist,players`, or `gcloud firestore databases delete`, with console routes, ending with the check that `photos` is empty). Ticket 40's body is unchanged.

Unverified: no `gcloud` command was run, so none of the commands or flags were checked against an installed `gcloud` (`run services update --min-instances`, `run services describe --format`, `firestore bulk-delete`, `firestore operations list`, `firestore databases delete`, `auth application-default login`); console menu names are from memory. No code changed.

Left for the human: steps 1-9 above (consent, import, deploy, phone checks, test Round, registration day, after-camp deletion) and the remaining acceptance boxes.

2026-12-29: the steps above change as follows, for the Portal and after the deploy review. Where they differ, follow this comment.

- **Do step 3 before step 2**: the CSV is imported on the admin panel, which must be deployed first.
- **Step 7, "No phone or Telegram"** is now two cases. A phone with a browser but no Telegram: take the photo, press **No Telegram?** on the desk page, and they join on the Portal ([the runbook's Portal section](40-cloud-run-deploy.md#portal)); check "Joined on the Portal". No phone at all: take the photo anyway, as before.
- **Step 9** now deletes the **whole database**, because the results hold names too. That includes `portalMessages`. It also stops the service and deletes the logs, and clears the photos kept in the GMs' browsers. Follow the runbook's After camp section from top to bottom. If you delete collections instead, check that both `photos` and `portalMessages` are empty.
- **Step 1**: ask the organisers about the Portal too. It shows a photo on a web page, where saving cannot be blocked.
