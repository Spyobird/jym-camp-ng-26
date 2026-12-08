import type { Firestore } from '@google-cloud/firestore';

// config/current: currentRoundId and lastSettings per mode (spec, Proposed data model). Absent until first written.
export async function readConfigCurrent(db: Firestore) {
  return (await db.doc('config/current').get()).data();
}
