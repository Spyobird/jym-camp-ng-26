import type { Firestore, Transaction } from '@google-cloud/firestore';
import type { Outbound } from '../bot/sendQueue.ts';
import type { Code, Command, Config, Death, Game, Outcome, Participant, Round } from '../engine/round.ts';

export type Rounds = {
  // Every state-changing action. Reads the Game, runs the pure command and commits its writes in one transaction,
  // so the command's guard is re-checked against committed state (first write wins). Messages are sent only after the commit.
  // codeToken: a scanned token; the transaction also reads codes/{codeToken} into game.code.
  runCommand(command: Command, codeToken?: string): Promise<Outcome>;
  current(): Promise<Game>;
};

export function roundStore(db: Firestore, send: (messages: Outbound[]) => void): Rounds {
  async function read(t: Transaction, codeToken?: string): Promise<Game> {
    const config = (await t.get(db.doc('config/current'))).data() as Config | undefined;
    const id = config?.currentRoundId;
    const round = id ? ((await t.get(db.doc(`rounds/${id}`))).data() as Round) : undefined;
    const participants = id ? (await t.get(db.collection(`rounds/${id}/participants`))).docs : [];
    const deaths = id ? (await t.get(db.collection(`rounds/${id}/deaths`))).docs : [];
    // The token is typed by anyone: only a well-formed one becomes a document path.
    const code = codeToken && /^[\w-]{1,64}$/.test(codeToken) ? ((await t.get(db.doc(`codes/${codeToken}`))).data() as Code | undefined) : undefined;
    const everyone = (await t.get(db.collection('players'))).docs; // off-Roster names too, for a removed player's result line
    const roster = everyone.filter((d) => d.data().onRoster);
    return {
      config,
      round,
      participants: Object.fromEntries(participants.map((d) => [d.id, d.data() as Participant])),
      roster: roster.map((d) => ({ id: d.id, name: d.data().name, chatId: d.data().chatId, awaitingName: d.data().joinState === 'awaitingName' })),
      names: Object.fromEntries(everyone.flatMap((d) => (d.data().name ? [[d.id, d.data().name]] : []))),
      deaths: Object.fromEntries(deaths.map((d) => [d.id, d.data() as Death])),
      code,
    };
  }

  return {
    async runCommand(command, codeToken) {
      const outcome = await db.runTransaction(async (t) => {
        const outcome = command(await read(t, codeToken));
        if ('refusal' in outcome) return outcome;
        const { roundId, round, participants = {}, deaths = {}, config, code, players = {} } = outcome;
        // One live code per owner: a new live code cancels the owner's earlier live ones. Read before any write.
        const codes = db.collection('codes');
        const live = code?.state === 'live' ? (await t.get(codes.where('owner', '==', code.owner).where('state', '==', 'live'))).docs : [];
        for (const d of live) t.update(d.ref, { state: 'cancelled' });
        if (code) t.set(codes.doc(code.token), code);
        if (round) t.set(db.doc(`rounds/${roundId}`), round, { merge: true });
        for (const [id, p] of Object.entries(participants)) t.set(db.doc(`rounds/${roundId}/participants/${id}`), p, { merge: true });
        for (const [id, d] of Object.entries(deaths)) t.set(db.doc(`rounds/${roundId}/deaths/${id}`), d);
        if (config) t.set(db.doc('config/current'), config, { merge: true });
        for (const [id, p] of Object.entries(players)) t.set(db.doc(`players/${id}`), p, { merge: true });
        return outcome;
      });
      if (outcome.messages) send(outcome.messages);
      return outcome;
    },
    current: () => db.runTransaction(read, { readOnly: true }),
  };
}

// The send queue's callback once a Target-carrying message is delivered.
export const recordTargetSent = (db: Firestore, m: Outbound) =>
  db.doc(`rounds/${m.roundId}/participants/${m.playerId}`).update({ targetSentRotation: m.targetRotation });

// A Target message is held back when its Round is no longer In play (Paused, Wrap-up, Ended), or has applied a later
// Rotation (an older unsent Target is dropped, ticket 39). One document read.
export const targetsHeld = async (db: Firestore, m: Outbound) => {
  const round = (await db.doc(`rounds/${m.roundId}`).get()).data() as Round | undefined;
  return round?.state !== 'In play' || round.currentRotation > m.targetRotation!;
};

// Just the current Round, in two document reads: what the Rotation driver polls every second.
export async function currentRound(db: Firestore) {
  const id = ((await db.doc('config/current').get()).data() as Config | undefined)?.currentRoundId;
  return id ? ((await db.doc(`rounds/${id}`).get()).data() as Round) : undefined;
}
