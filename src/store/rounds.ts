import type { Firestore, Transaction } from '@google-cloud/firestore';
import type { Outbound } from '../bot/sendQueue.ts';
import type { Command, Config, Game, Outcome, Participant, Round } from '../engine/round.ts';

export type Rounds = {
  // Every state-changing action. Reads the Game, runs the pure command and commits its writes in one transaction,
  // so the command's guard is re-checked against committed state (first write wins). Messages are sent only after the commit.
  runCommand(command: Command): Promise<Outcome>;
  current(): Promise<Game>;
};

export function roundStore(db: Firestore, send: (messages: Outbound[]) => void): Rounds {
  async function read(t: Transaction): Promise<Game> {
    const config = (await t.get(db.doc('config/current'))).data() as Config | undefined;
    const id = config?.currentRoundId;
    const round = id ? ((await t.get(db.doc(`rounds/${id}`))).data() as Round) : undefined;
    const participants = id ? (await t.get(db.collection(`rounds/${id}/participants`))).docs : [];
    const roster = (await t.get(db.collection('players').where('onRoster', '==', true))).docs;
    return {
      config,
      round,
      participants: Object.fromEntries(participants.map((d) => [d.id, d.data() as Participant])),
      roster: roster.map((d) => ({ id: d.id, name: d.data().name, chatId: d.data().chatId, awaitingName: d.data().joinState === 'awaitingName' })),
    };
  }

  return {
    async runCommand(command) {
      const outcome = await db.runTransaction(async (t) => {
        const outcome = command(await read(t));
        if ('refusal' in outcome) return outcome;
        const { roundId, round, participants = {}, config, code } = outcome;
        // One live code per owner: a new code cancels the owner's earlier live ones. Read before any write.
        const codes = db.collection('codes');
        const live = code ? (await t.get(codes.where('owner', '==', code.owner).where('state', '==', 'live'))).docs : [];
        for (const d of live) t.update(d.ref, { state: 'cancelled' });
        if (code) t.set(codes.doc(code.token), code);
        if (round) t.set(db.doc(`rounds/${roundId}`), round, { merge: true });
        for (const [id, p] of Object.entries(participants)) t.set(db.doc(`rounds/${roundId}/participants/${id}`), p, { merge: true });
        if (config) t.set(db.doc('config/current'), config, { merge: true });
        return outcome;
      });
      if (!('refusal' in outcome)) send(outcome.messages);
      return outcome;
    },
    current: () => db.runTransaction(read, { readOnly: true }),
  };
}

// The send queue's callback once a Target-carrying message is delivered.
export const recordTargetSent = (db: Firestore, m: Outbound) =>
  db.doc(`rounds/${m.roundId}/participants/${m.playerId}`).update({ targetSentRotation: m.targetRotation });

// Just the current Round, in two document reads: what the Rotation driver polls every second.
export async function currentRound(db: Firestore) {
  const id = ((await db.doc('config/current').get()).data() as Config | undefined)?.currentRoundId;
  return id ? ((await db.doc(`rounds/${id}`).get()).data() as Round) : undefined;
}
