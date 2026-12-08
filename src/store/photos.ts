import type { Firestore } from '@google-cloud/firestore';

// photos/{entryId}: one registration photo per Namelist entry (ADR 0004). Nothing listens on it and no command's transaction reads it.
export type Photo = { jpeg: Uint8Array; takenAt: number };

export type Photos = {
  // The new photoAt, or undefined when no entry has that id.
  save(entryId: string, jpeg: Uint8Array): Promise<number | undefined>;
  get(entryId: string): Promise<Photo | undefined>;
};

export function photoStore(db: Firestore): Photos {
  return {
    // One transaction: the photo, and the entry's photoAt with its old Telegram file_id cleared, so a retake is uploaded afresh.
    save: (entryId, jpeg) =>
      db.runTransaction(async (t) => {
        const entry = db.doc(`namelist/${entryId}`);
        if (!(await t.get(entry)).exists) return undefined;
        const takenAt = Date.now();
        t.set(db.doc(`photos/${entryId}`), { jpeg: Buffer.from(jpeg), takenAt });
        t.update(entry, { photoAt: takenAt, photoFileId: null });
        return takenAt;
      }),

    get: async (entryId) => (await db.doc(`photos/${entryId}`).get()).data() as Photo | undefined,
  };
}
