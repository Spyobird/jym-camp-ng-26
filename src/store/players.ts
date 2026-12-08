import { Timestamp } from '@google-cloud/firestore';
import type { Firestore } from '@google-cloud/firestore';
import { joinRound } from '../engine/roster.ts';
import type { Config, Participant, Round } from '../engine/round.ts';

// players/{telegramUserId} (spec, Proposed data model). name, nameKey and joinedAt are set once a name is accepted.
export type Player = {
  chatId: number;
  name?: string;
  nameKey?: string;
  onRoster: boolean;
  joinState: 'awaitingName' | 'joined' | 'removed'; // removed: a GM's Remove cleared any name wait
  joinedAt?: Timestamp;
};

export type NameCheck = { result: 'empty' } | { result: 'taken'; holder: string } | { result: 'accepted'; name: string; nameKey: string };

// askedAgain: the player is on the Roster already and is retyping after Ask again.
// reply: on an accepted first join, the confirmation chosen by the Round state (joinRound).
export type NameDecision =
  | { result: 'ignored' } // not awaiting a name, e.g. a re-delivered old update
  | (NameCheck & { askedAgain: boolean; reply?: string });

export type Players = {
  // Sets the account to awaiting a name; false (and no write) when it is already on the Roster.
  startJoin(userId: string, chatId: number): Promise<boolean>;
  submitName(userId: string, typed: string): Promise<NameDecision>;
  roster(): Promise<{ id: string; name: string }[]>;
  // A GM's rename; 'ignored' when the player is not on the Roster.
  rename(userId: string, typed: string): Promise<NameCheck | { result: 'ignored' }>;
  // Sets a Roster player to awaiting a name, keeping them on the Roster; their chatId, or undefined when not on the Roster.
  askAgain(userId: string): Promise<number | undefined>;
};

export const nameKey = (name: string) => name.replace(/\s/g, '').toLowerCase();

// The uniqueness rule for every way a name is set: trimmed, not empty, no other Roster player's nameKey.
export function checkName(userId: string, typed: string, others: (Player & { id: string })[]): NameCheck {
  const name = typed.trim();
  if (!name) return { result: 'empty' };
  const key = nameKey(name);
  const holder = others.find((p) => p.id !== userId && p.onRoster && p.nameKey === key);
  return holder ? { result: 'taken', holder: holder.name! } : { result: 'accepted', name, nameKey: key };
}

// The join rules, given the player and any players whose nameKey may match.
export function decideName(userId: string, typed: string, player: Player | undefined, others: (Player & { id: string })[]): NameDecision {
  if (player?.joinState !== 'awaitingName') return { result: 'ignored' };
  return { ...checkName(userId, typed, others), askedAgain: player.onRoster };
}

export function playerStore(db: Firestore): Players {
  const players = db.collection('players');
  return {
    startJoin: (userId, chatId) =>
      db.runTransaction(async (t) => {
        const ref = players.doc(userId);
        if ((await t.get(ref)).data()?.onRoster) return false;
        t.set(ref, { chatId, onRoster: false, joinState: 'awaitingName' }, { merge: true });
        return true;
      }),

    // The uniqueness check and the write are one transaction, so two people typing the same name cannot both get it.
    submitName: (userId, typed) =>
      db.runTransaction(async (t) => {
        const ref = players.doc(userId);
        const player = (await t.get(ref)).data() as Player | undefined;
        const sameKey = await t.get(players.where('nameKey', '==', nameKey(typed)));
        // The Round as it stands at acceptance decides the reply and any participant, in this same transaction.
        const roundId = ((await t.get(db.doc('config/current'))).data() as Config | undefined)?.currentRoundId;
        const round = roundId ? ((await t.get(db.doc(`rounds/${roundId}`))).data() as Round | undefined) : undefined;
        const participantRef = roundId ? db.doc(`rounds/${roundId}/participants/${userId}`) : undefined;
        const participant = participantRef ? ((await t.get(participantRef)).data() as Participant | undefined) : undefined;
        const decision = decideName(userId, typed, player, sameKey.docs.map((d) => ({ id: d.id, ...(d.data() as Player) })));
        if (decision.result !== 'accepted') return decision;
        const named = { name: decision.name, nameKey: decision.nameKey, joinState: 'joined' };
        // A retype after Ask again keeps the original joinedAt and the player's place in the Round.
        if (decision.askedAgain) {
          t.update(ref, named);
          return decision;
        }
        t.update(ref, { ...named, onRoster: true, joinedAt: Timestamp.now() });
        const join = joinRound(round, participant, decision.name);
        if (join.participant) t.set(participantRef!, join.participant);
        return { ...decision, reply: join.reply };
      }),

    roster: async () =>
      (await players.where('onRoster', '==', true).get()).docs.map((d) => ({ id: d.id, name: d.data().name })),

    rename: (userId, typed) =>
      db.runTransaction(async (t) => {
        const ref = players.doc(userId);
        const player = (await t.get(ref)).data() as Player | undefined;
        const sameKey = await t.get(players.where('nameKey', '==', nameKey(typed)));
        if (!player?.onRoster) return { result: 'ignored' as const };
        const check = checkName(userId, typed, sameKey.docs.map((d) => ({ id: d.id, ...(d.data() as Player) })));
        if (check.result === 'accepted') t.update(ref, { name: check.name, nameKey: check.nameKey });
        return check;
      }),

    askAgain: (userId) =>
      db.runTransaction(async (t) => {
        const ref = players.doc(userId);
        const player = (await t.get(ref)).data() as Player | undefined;
        if (!player?.onRoster) return undefined;
        t.update(ref, { joinState: 'awaitingName' });
        return player.chatId;
      }),
  };
}
