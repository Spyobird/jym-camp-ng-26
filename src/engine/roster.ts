import type { Outbound } from '../bot/sendQueue.ts';
import { askAgain, joined, lateJoinerClosed, lateJoinerDeathmatch, removedFromRoster } from '../bot/messages.ts';
import { repairRing } from './death.ts';
import { isLiving, stopAtLastAlive } from './living.ts';
import type { Game, Outcome, Participant, Round } from './round.ts';

// A claimed Namelist entry (a first join, or a comeback after Remove): the Round state at that moment decides the reply and
// the participant to write (spec, Join flow: Joined confirmation). A Deathmatch late joiner is waiting, for the next Rotation;
// a removed participant keeps their Kills (default, Open questions admin 16). In Battle Royale or any Wrap-up the
// player is Not in this Round: no participant, or one that stays removed.
export function joinRound(round: Round | undefined, participant: Participant | undefined, name: string): { reply: string; participant?: Participant } {
  if (!round || round.state === 'Ended') return { reply: joined(name) };
  if (round.mode === 'Battle Royale' || round.state === 'Wrap-up') return { reply: lateJoinerClosed(name) };
  return { reply: lateJoinerDeathmatch(name), participant: { kills: 0, recentHitmen: [], ...participant, state: 'waiting', returnedAt: null } };
}

// Remove, any time and in any player state: off the Roster with the claim on their Namelist entry released and its personal
// link cancelled, the participant (if any) removed, and an In-ring player's ring repaired as at a death, with no death record and no Kill.
// Refused for the last living player of a last-alive Wrap-up: without them the Round has no true result.
// Ask again is the same Remove with the Ask again message. A Portal player gets neither: their session has ended and the page says so.
export function removePlayer(game: Game, playerId: string, now: number, asked = false): Outcome {
  const player = game.roster.find((p) => p.id === playerId);
  if (!player) return { refusal: 'Not on the Roster.' };
  const roundId = game.config?.currentRoundId ?? '';
  const round = game.round;
  const participant = game.participants[playerId];
  if (round?.state === 'Wrap-up' && round.wrapUpReason === 'last alive' && participant && isLiving(participant)) {
    return { refusal: `${player.name} is the last one standing: confirm the result first.` };
  }
  const participants: Record<string, Partial<Participant>> = participant ? { [playerId]: { state: 'removed' } } : {};
  const messages: Outbound[] = player.chatId === null ? [] : [{ playerId, roundId, chatId: player.chatId, text: asked ? askAgain() : removedFromRoster() }];
  const namelist = player.entryId ? { [player.entryId]: { claimedBy: null, portalKey: null } } : {};
  const outcome = { roundId, players: { [playerId]: { onRoster: false, entryId: null } }, namelist, participants, messages };
  if (!round?.ring.includes(playerId)) return stopAtLastAlive(game, outcome, now); // a Waiting player was living too

  const { round: ringWrite, messages: inherited } = repairRing(game, playerId, participants);
  messages.push(...inherited);
  return stopAtLastAlive(game, { ...outcome, round: ringWrite }, now);
}
