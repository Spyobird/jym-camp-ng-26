import { Timestamp } from '@google-cloud/firestore';
import type { Firestore } from '@google-cloud/firestore';

// players/{telegramUserId} (spec, Proposed data model). name, nameKey and joinedAt are set once a name is accepted.
export type Player = {
  chatId: number;
  name?: string;
  nameKey?: string;
  onRoster: boolean;
  joinState: 'awaitingName' | 'joined';
  joinedAt?: Timestamp;
};

export type NameDecision =
  | { result: 'ignored' } // not awaiting a name, e.g. a re-delivered old update
  | { result: 'empty' }
  | { result: 'taken'; holder: string }
  | { result: 'accepted'; name: string; nameKey: string };

export type Players = {
  // Sets the account to awaiting a name; false (and no write) when it is already on the Roster.
  startJoin(userId: string, chatId: number): Promise<boolean>;
  submitName(userId: string, typed: string): Promise<NameDecision>;
  roster(): Promise<{ id: string; name: string }[]>;
};

export const nameKey = (name: string) => name.replace(/\s/g, '').toLowerCase();

// The join rules, given the player and any players whose nameKey may match.
export function decideName(userId: string, typed: string, player: Player | undefined, others: (Player & { id: string })[]): NameDecision {
  if (player?.joinState !== 'awaitingName') return { result: 'ignored' };
  const name = typed.trim();
  if (!name) return { result: 'empty' };
  const key = nameKey(name);
  const holder = others.find((p) => p.id !== userId && p.onRoster && p.nameKey === key);
  return holder ? { result: 'taken', holder: holder.name! } : { result: 'accepted', name, nameKey: key };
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
        const decision = decideName(userId, typed, player, sameKey.docs.map((d) => ({ id: d.id, ...(d.data() as Player) })));
        if (decision.result === 'accepted') {
          t.update(ref, { name: decision.name, nameKey: decision.nameKey, onRoster: true, joinState: 'joined', joinedAt: Timestamp.now() });
        }
        return decision;
      }),

    roster: async () =>
      (await players.where('onRoster', '==', true).get()).docs.map((d) => ({ id: d.id, name: d.data().name })),
  };
}
