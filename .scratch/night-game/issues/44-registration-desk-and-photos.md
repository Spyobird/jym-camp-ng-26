# Registration desk page: find an entry and take its photo

Type: task
Status: resolved
Blocked by: 43

## Goal

On a phone, a GM opens the Registration desk page, finds a person's Namelist entry, takes their photo with the camera or picks one from the library, and saves it. The photo then shows on that entry's row in the Namelist area. A retake replaces it.

## Scope

Rules are in [spec.md](../spec.md); vocabulary in [GLOSSARY.md](../../../GLOSSARY.md).

**Environment limits**: Java here is 1.8, so the Firestore emulator cannot run. Firestore code is untested locally; emulator tests skip without `FIRESTORE_EMULATOR_HOST`. Test the routes against an in-memory stand-in. Checking on real phones is the human's ([Registration day and after camp (manual)](48-registration-day-and-after-camp.md)); check here in Chrome's device mode. Nothing is deployed by an agent.

**Photo store** ([ADR 0004](../../../docs/adr/0004-photos-stored-in-firestore.md)): `photos/{entryId}` with `jpeg` (bytes) and `takenAt`. Put it in its own small store (for example `src/store/photos.ts`: save and get). Saving is one transaction or batch: write `photos/{entryId}`, and on `namelist/{entryId}` set `photoAt` to the same `takenAt` and clear `photoFileId` (a retake must not reuse the old Telegram `file_id`). Refuse an unknown entry. `src/store/rounds.ts` must not read `photos`; nothing listens on it.

**Routes**, behind the passcode:
- `POST /api/admin/namelist/:id/photo` with the raw JPEG body. Refuse over 700 KB (use Hono's body limit so a big body is not read whole) and anything that does not start with the JPEG bytes `FF D8 FF`. 404 unknown entry.
- `GET /api/admin/namelist/:id/photo?t=<photoAt>` returns the JPEG with a long private cache header; the `t` changes on a retake, so the browser fetches the new one. 404 when there is no photo.
- `/api/admin/state` namelist rows gain `photoAt` (null for no photo).

**Desk page**, inside the admin app (spec, Web pages: the admin entry point includes it), for example a Registration desk view reached by a link or hash in `web/admin.tsx`. Laid out for a phone.
1. **Find**: a search on the Namelist matching any part of the name, ignoring case, as the GM types. Each match shows its photo (if any) and "not joined" (claims arrive in ticket 45). Add entry is offered here too (ticket 43's route).
2. **Take photo**: an `<input type="file" accept="image/*">` with no `capture` attribute, so a phone offers the camera or the library. Shrink in the browser to at most 800 pixels on the longest side, JPEG quality 0.8, honouring the photo's orientation (`createImageBitmap(file, { imageOrientation: 'from-image' })`, then a canvas). Show the result; save it on a tap. Show the service's refusal if it refuses.
3. The join link QR is ticket 46's. Leave the place for it after a save.

**Namelist area** (ticket 43): each row shows the photo, loaded lazily, or "no photo", and a Take photo button that opens the desk page on that entry.

## Not in scope

- The join link and its QR code: [Join link at the registration desk](46-join-link-at-the-desk.md).
- Photos on HQ desk rows (needs a player's entry): [Join by claiming a Namelist entry](45-claim-by-name-search.md).
- Sending photos on Telegram: [Target photos](47-target-photos-and-kill-split.md).
- Altering photos: out of scope (spec).

## Spec sections

In [spec.md](../spec.md):
- Admin panel: Access (registration desk phones; photos behind the passcode); Screen layout (areas 6 and 7); Namelist and Roster management (Take photo); Registration desk (Find, Take photo)
- Architecture: Web pages (photo route); Datastore (photos); Proposed data model (`photos`, `photoAt`, `photoFileId`)
- Operations on the night: Registration day (uploading from the library after an outage)

## Acceptance

- [x] Unit test: a pure size function fits 4032x3024 to 800x600 and 3024x4032 to 600x800, and leaves 640x480 alone.
- [x] Route test: a body over 700 KB is refused; a PNG is refused; an unknown entry is 404; all are 401 without the session.
- [x] Route test: a saved photo sets `photoAt` and clears `photoFileId`; GET returns the same bytes with the cache header; GET with no photo is 404.
- [ ] Emulator test written (skips without `FIRESTORE_EMULATOR_HOST`): save, retake, read back. Unticked until run.
- [ ] Manual, Chrome device mode at phone width: find an entry, pick a large portrait JPEG, see it shrunk and upright, save; the Namelist row shows it; a retake replaces it.
- [x] Existing tests still pass.

## Open questions

- **Photo size** (spec Open questions, Namelist and photos 10): does not block; build the spec's default (800 px, quality 0.8, refuse over 700 KB).
- **Who may see photos** (Namelist and photos 13): does not block; anyone with the passcode.
- **Consent** (Namelist and photos 1): does not block building; it blocks registration day (ticket 48). Use test photos.

## Comments

2026-12-08: Built. `src/store/photos.ts`: `Photo = {jpeg: Uint8Array, takenAt: number}` and `photoStore(db)` with `save(entryId, jpeg)` (one transaction: refuses an unknown entry with `undefined`; writes `photos/{entryId}` `{jpeg, takenAt}` and sets the entry's `photoAt = takenAt`, `photoFileId = null`; answers the new `photoAt`) and `get(entryId)`. `createApp` takes a new `photos: Photos`. Routes: `POST /api/admin/namelist/:id/photo` (raw JPEG body; 413 `{error}` over 700 KB via Hono's `bodyLimit`, 400 not starting `FF D8 FF`, 404 unknown entry, 200 `{photoAt}`); `GET /api/admin/namelist/:id/photo?t=<photoAt>` (the JPEG, `cache-control: private, max-age=31536000, immutable`; 404 no photo; `t` is only a cache key, not checked). `/api/admin/state` namelist rows gain `photoAt` (epoch ms or null).

- Desk page: `web/admin.tsx` `RegistrationDesk`, reached by `#desk` (Find, Add entry) and `#desk/<entryId>` (Take photo); a link in the Namelist area opens it, and each Namelist row has a photo column (lazy `<img>`, or "no photo") and a Take photo button. The shrink is `web/photo.ts` (`fitSize`, tested; `shrinkPhoto(file)`, browser only). After a save the desk stays on the entry showing the saved photo and "Photo of <name> saved."; ticket 46's join link QR goes where the comment marks it. "not joined" is hard-coded until ticket 45.
- 700 KB is 700 x 1024 bytes.
- Manual check, Chrome against `createApp` on an in-memory stand-in store: search "SAR" found Sarah T; a 4032x3024 JPEG tagged Rotate 90 CW (1.3 MB) became a 600x800 JPEG of 31 KB (upright: the raw pixels were landscape); saved; the Namelist row showed it; a retake (3000x2000) replaced it with a new `?t=`; Take photo on a row opened the desk on that entry; Add entry on the desk refused a taken name and added a new one. The Chrome window would not narrow, so the page was not seen at phone width: that box stays unticked for ticket 48's phone check.
- Unverified: the Firestore code (`photoStore.save` transaction and `photoStore.get`) never ran; the emulator test in `src/store/photos.test.ts` is written and skips without `FIRESTORE_EMULATOR_HOST`. Not tried: a real phone camera or HEIC library picture (ticket 48).
