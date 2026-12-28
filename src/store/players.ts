import { FieldValue, Timestamp } from '@google-cloud/firestore';
import type { Firestore } from '@google-cloud/firestore';
import { joinRound } from '../engine/roster.ts';
import type { Config, Participant, Round } from '../engine/round.ts';
import type { ClaimFlag, Entry } from './namelist.ts';
import type { PortalMessage } from './portalMessages.ts';

// players/{playerId} (spec, Proposed data model): the Telegram user ID, or web-<entryId> for a Portal player.
// name is a copy of the claimed entry's, kept after a Remove for result lines.
export type Player = {
  chatId: number | null; // null marks a Portal player
  entryId: string | null; // null after Remove or Ask again
  name: string;
  telegramName: string; // first and last name at claim time
  username: string | null;
  onRoster: boolean;
  joinedAt: Timestamp;
};

// Who is behind a claim or a search: a Telegram account, from the update, or a Portal player (chatId null).
export type Account = { userId: string; chatId: number | null; telegramName: string; username: string | null };

// joined: reply is joinRound's (Joined, or a late joiner's); participant, any it gives for the current Round.
export type ClaimDecision =
  | { result: 'badEntry' }
  | { result: 'onRoster'; name: string }
  | { result: 'alreadyClaimed' }
  | { result: 'joined'; reply: string; participant?: Participant };

export type Players = {
  // One transaction: an entry has at most one claim, an account at most one entry. An Already claimed refusal flags the entry.
  // link, for a Portal player: key, their session's, is a badEntry unless it is still the entry's (the live cache may trail an
  // Ask again). A claim that is written replaces it with newKey, so no other browser that opened the link stays signed in.
  claim(account: Account, entryId: string, link?: { key: string; newKey: string }): Promise<ClaimDecision>;
  // A name search whose only matches are claimed: a flag on each.
  flag(account: Account, entryIds: string[]): Promise<void>;
};

// The claim rules, given what the transaction read.
export function decideClaim(
  userId: string,
  entry: Entry | undefined,
  player: Player | undefined,
  round: Round | undefined,
  participant: Participant | undefined,
): ClaimDecision {
  if (!entry) return { result: 'badEntry' };
  if (player?.onRoster) return { result: 'onRoster', name: player.name };
  if (entry.claimedBy && entry.claimedBy !== userId) return { result: 'alreadyClaimed' };
  return { result: 'joined', ...joinRound(round, participant, entry.name) };
}

const flagOf = (account: Account): ClaimFlag => ({ at: Date.now(), telegramName: account.telegramName, username: account.username });

export function playerStore(db: Firestore): Players {
  return {
    // Reads the entry, the account's player document and the Round state, so two accounts cannot claim one entry
    // and one account cannot claim two: a concurrent claim conflicts on a read document and retries.
    claim: (account, entryId, link) =>
      db.runTransaction(async (t) => {
        const entryRef = db.doc(`namelist/${entryId}`);
        const playerRef = db.doc(`players/${account.userId}`);
        const entry = (await t.get(entryRef)).data() as Entry | undefined;
        // This claim's own commit went through and only its reply was lost, so the client ran it again. The bot, which sends the reply, has no link.
        if (link && entry?.portalKey === link.newKey) return { result: 'joined', reply: '' };
        if (account.chatId === null && (!entry?.portalKey || entry.portalKey !== link?.key)) return { result: 'badEntry' };
        const player = (await t.get(playerRef)).data() as Player | undefined;
        const roundId = ((await t.get(db.doc('config/current'))).data() as Config | undefined)?.currentRoundId;
        const round = roundId ? ((await t.get(db.doc(`rounds/${roundId}`))).data() as Round | undefined) : undefined;
        const participantRef = roundId ? db.doc(`rounds/${roundId}/participants/${account.userId}`) : undefined;
        const participant = participantRef ? ((await t.get(participantRef)).data() as Participant | undefined) : undefined;
        const decision = decideClaim(account.userId, entry, player, round, participant);
        if (decision.result === 'alreadyClaimed') t.update(entryRef, { claimFlags: FieldValue.arrayUnion(flagOf(account)) });
        if (decision.result !== 'joined') return decision;
        t.update(entryRef, { claimedBy: account.userId, ...(account.chatId === null && { portalKey: link!.newKey }) });
        const { chatId, telegramName, username } = account;
        t.set(playerRef, { chatId, entryId, name: entry!.name, telegramName, username, onRoster: true, joinedAt: Timestamp.now() } satisfies Player);
        if (decision.participant) t.set(participantRef!, decision.participant);
        // A Portal player's reply, in place of any messages of the entry's previous holder.
        if (chatId === null) t.set(db.doc(`portalMessages/${account.userId}`), { messages: [{ at: Date.now(), text: decision.reply } satisfies PortalMessage] });
        return decision;
      }),

    flag: async (account, entryIds) => {
      const batch = db.batch(); // atomic: every flag or none
      for (const id of entryIds) batch.update(db.doc(`namelist/${id}`), { claimFlags: FieldValue.arrayUnion(flagOf(account)) });
      await batch.commit();
    },
  };
}
