import type { Outbound } from '../bot/sendQueue.ts';
import { inheritedTarget, joined, lateJoinerClosed, lateJoinerDeathmatch, removedFromRoster } from '../bot/messages.ts';
import { removeFromRing, updateRecentHitmen } from './ring.ts';
import type { Game, Outcome, Participant, Round } from './round.ts';

// A name accepted on a first join (or a comeback after Remove): the Round state at that moment decides the reply and
// the participant to write (spec, Join flow: Name prompt). A Deathmatch late joiner is waiting, for the next Rotation;
// a removed participant keeps their Kills (default, Open questions admin 16). In Battle Royale or any Wrap-up the
// player is Not in this Round: no participant, or one that stays removed.
export function joinRound(round: Round | undefined, participant: Participant | undefined, name: string): { reply: string; participant?: Participant } {
  if (!round || round.state === 'Ended') return { reply: joined(name) };
  if (round.mode === 'Battle Royale' || round.state === 'Wrap-up') return { reply: lateJoinerClosed(name) };
  return { reply: lateJoinerDeathmatch(name), participant: { kills: 0, recentHitmen: [], ...participant, state: 'waiting' } };
}

// Remove, any time and in any player state: off the Roster with any name wait cleared, the participant (if any) removed,
// and an In-ring player's ring repaired as at a death, with no death record and no Kill.
export function removePlayer(game: Game, playerId: string): Outcome {
  const player = game.roster.find((p) => p.id === playerId);
  if (!player) return { refusal: 'Not on the Roster.' };
  const roundId = game.config?.currentRoundId ?? '';
  const round = game.round;
  const participants: Record<string, Partial<Participant>> = game.participants[playerId] ? { [playerId]: { state: 'removed' } } : {};
  const messages: Outbound[] = [{ playerId, roundId, chatId: player.chatId, text: removedFromRoster() }];
  const outcome = { roundId, players: { [playerId]: { onRoster: false, joinState: 'removed' as const } }, participants, messages };
  if (!round?.ring.includes(playerId)) return outcome;

  const { ring, hitmanId, inheritedTargetId } = removeFromRing(round.ring, playerId);
  if (hitmanId && inheritedTargetId) {
    const rotation = round.currentRotation;
    participants[inheritedTargetId] = { recentHitmen: updateRecentHitmen(game.participants[inheritedTargetId]?.recentHitmen ?? [], hitmanId, rotation, rotation) };
    const hitman = game.roster.find((p) => p.id === hitmanId);
    const target = game.roster.find((p) => p.id === inheritedTargetId);
    if (round.state === 'In play' && hitman) {
      messages.push({ playerId: hitmanId, roundId, chatId: hitman.chatId, text: inheritedTarget(target?.name ?? ''), targetRotation: rotation });
    }
  }
  return { ...outcome, round: { ring } };
}
