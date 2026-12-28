import { expect, it } from 'vitest';
import { Firestore } from '@google-cloud/firestore';
import { photoStore } from './photos.ts';
import { newEntry } from './namelist.ts';

// Needs the Firestore emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vitest run src/store
it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('save, retake and read back a photo; a retake clears the file_id; an unknown entry is refused', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  const photos = photoStore(db);
  await db.doc('namelist/e1').set({ ...newEntry('Ana L'), photoFileId: 'old' });

  const first = await photos.save('e1', new Uint8Array([0xff, 0xd8, 0xff, 1]));
  expect(await photos.get('e1')).toEqual({ jpeg: Buffer.from([0xff, 0xd8, 0xff, 1]), takenAt: first });
  expect((await db.doc('namelist/e1').get()).data()).toMatchObject({ photoAt: first, photoFileId: null });

  await db.doc('namelist/e1').update({ photoFileId: 'sent' });
  const retake = await photos.save('e1', new Uint8Array([0xff, 0xd8, 0xff, 2]));
  expect(await photos.get('e1')).toEqual({ jpeg: Buffer.from([0xff, 0xd8, 0xff, 2]), takenAt: retake });
  expect((await db.doc('namelist/e1').get()).data()).toMatchObject({ photoAt: retake, photoFileId: null });

  expect(await photos.save('nope', new Uint8Array([0xff, 0xd8, 0xff]))).toBeUndefined();
  expect((await db.doc('photos/nope').get()).exists).toBe(false);
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('a file_id is stored only for the photo it was uploaded from; a refused one is cleared only if still held', async () => {
  const db = new Firestore({ projectId: `test-${crypto.randomUUID()}` });
  const photos = photoStore(db);
  await db.doc('namelist/e1').set(newEntry('Ana L'));
  const takenAt = (await photos.save('e1', new Uint8Array([0xff, 0xd8, 0xff, 1])))!;
  const fileId = async () => (await db.doc('namelist/e1').get()).get('photoFileId');

  await photos.setFileId('e1', takenAt, 'first');
  expect(await fileId()).toBe('first');
  await photos.clearFileId('e1', 'other');
  expect(await fileId()).toBe('first');
  await photos.clearFileId('e1', 'first');
  expect(await fileId()).toBeNull();

  await photos.save('e1', new Uint8Array([0xff, 0xd8, 0xff, 2])); // a retake after the upload
  await photos.setFileId('e1', takenAt, 'stale');
  expect(await fileId()).toBeNull();
});
