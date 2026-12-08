---
status: proposed
---

# Registration photos are stored in Firestore, one small document per Namelist entry, and reused on Telegram by file_id

Each registration photo is shrunk on the desk phone to a JPEG of at most 800 pixels on its longest side (typically under 150 KB) and stored as bytes in its own Firestore document, `photos/{entryId}`. It is kept out of every document a command's transaction reads: those transactions read the whole `players` collection on every action, and photo bytes there would multiply every read. The first time a photo is sent on Telegram, its `file_id` is stored on the small Namelist entry, and every later send reuses it and uploads nothing. We chose this because the service already runs on Firestore and its local emulator, and a shrunk photo fits well inside a document.

Status is proposed until the user confirms it.

## Considered Options

- A Cloud Storage bucket (the plan before photos were dropped): rejected. It adds a Google Cloud resource, its access rights, a client library and a local stand-in (there is no official local emulator), all for about 50 files of 150 KB. Its strengths, large files and public URLs, are not needed: Telegram takes the upload or a `file_id`, and the panel gets photos through a passcode-guarded route.
- Photo bytes inside the `players` document or the Round documents: rejected. Every command's transaction would read every photo.
- Telegram as the only store (upload once, keep only the `file_id`): rejected. Uploading needs a chat to send to before anyone has joined, the panel could not show a photo without fetching it back from Telegram, nothing would be kept as the source for future altering, and nothing could be deleted after camp.
- Full-size photos: rejected. A phone photo can pass Firestore's 1 MiB document limit and is slow to upload from a desk on mobile data.

## Consequences

- No new dependency, resource or emulator. Deleting the photos after camp is deleting one collection.
- The first send of each photo uploads it. That normally happens on registration day (the "Is this you?" or Joined message), so the night's Rotation bursts send `file_id`s only.
- A retake clears the stored `file_id`, so the next send uploads the new photo.
- A `file_id` belongs to the bot token. A new bot token means every photo is uploaded once more: the send path clears a refused `file_id`, sends that one message as text, and uploads on the next send.
- 800 pixels caps how far a future photo-altering feature can go without a retake. Accepted.
