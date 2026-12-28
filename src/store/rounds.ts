import { randomUUID } from 'node:crypto';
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

// How long a command waits for the ones before it. Past that it runs beside them, guarded by its transaction alone.
const MAX_WAIT_MS = 10_000;

// How many attempt IDs config/current keeps: more than the commands that can commit between a lost reply and its retry.
const KEPT_IDS = 50;

// Runs commands one after another in this process: every one reads the whole Game, so two at once conflict and retry for seconds.
function inTurn(run: Rounds['runCommand']): Rounds['runCommand'] {
  let last: Promise<unknown> = Promise.resolve();
  return (command, codeToken) => {
    const waited = new Promise((resolve) => setTimeout(resolve, MAX_WAIT_MS));
    const outcome = Promise.race([last, waited]).then(() => run(command, codeToken));
    last = outcome.catch(() => {});
    return outcome;
  };
}

export function roundStore(db: Firestore, send: (messages: Outbound[]) => void): Rounds {
  async function read(t: Transaction, codeToken?: string): Promise<Game & { config?: { commandIds?: string[] } }> {
    const config = (await t.get(db.doc('config/current'))).data() as (Config & { commandIds?: string[] }) | undefined;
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
      roster: roster.map((d) => ({ id: d.id, name: d.data().name, chatId: d.data().chatId, entryId: d.data().entryId })),
      names: Object.fromEntries(everyone.flatMap((d) => (d.data().name ? [[d.id, d.data().name]] : []))),
      deaths: Object.fromEntries(deaths.map((d) => [d.id, d.data() as Death])),
      code,
    };
  }

  return {
    runCommand: inTurn(async (command, codeToken) => {
      // A commit whose reply is lost is retried by the client against its own write. Each attempt stores its own ID, not one
      // for the call, as each may draw another ring: the attempt found stored is the one whose outcome stands.
      const attempts = new Map<string, Outcome>();
      const outcome = await db.runTransaction(async (t) => {
        const game = await read(t, codeToken);
        const commandIds = game.config?.commandIds ?? [];
        const committed = commandIds.find((id) => attempts.has(id));
        if (committed) return attempts.get(committed)!;
        const outcome = command(game);
        if ('refusal' in outcome) return outcome;
        const { roundId, round, participants = {}, deaths = {}, config, code, players = {}, namelist = {} } = outcome;
        // One live code per owner: a new live code cancels the owner's earlier live ones. Read before any write.
        const codes = db.collection('codes');
        const live = code?.state === 'live' ? (await t.get(codes.where('owner', '==', code.owner).where('state', '==', 'live'))).docs : [];
        for (const d of live) t.update(d.ref, { state: 'cancelled' });
        if (code) t.set(codes.doc(code.token), code);
        if (round) t.set(db.doc(`rounds/${roundId}`), round, { merge: true });
        for (const [id, p] of Object.entries(participants)) t.set(db.doc(`rounds/${roundId}/participants/${id}`), p, { merge: true });
        for (const [id, d] of Object.entries(deaths)) {
          const ref = db.doc(`rounds/${roundId}/deaths/${id}`);
          if (d) t.set(ref, d);
          else t.delete(ref);
        }
        const id = randomUUID();
        attempts.set(id, outcome);
        t.set(db.doc('config/current'), { ...config, commandIds: [...commandIds, id].slice(-KEPT_IDS) }, { merge: true });
        for (const [id, p] of Object.entries(players)) t.set(db.doc(`players/${id}`), p, { merge: true });
        for (const [id, e] of Object.entries(namelist)) t.set(db.doc(`namelist/${id}`), e, { merge: true });
        return outcome;
      });
      if (outcome.messages) send(outcome.messages);
      return outcome;
    }),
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
