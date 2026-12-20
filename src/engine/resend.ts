import { newTargetAlone } from '../bot/messages.ts';
import type { Outbound } from '../bot/sendQueue.ts';
import { loopOf, targetOf } from './ring.ts';
import type { Game } from './round.ts';

// The re-send after a restart or a failed send (spec, Delivery rules): each ring player's current Target, on a Rotation
// message, to everyone with a Target whose targetSentRotation is below currentRotation, unless waiting(id) (one is
// already queued for them). Only Playing holds Targets.
export function resendTargets(game: Game, waiting: (playerId: string) => boolean): Outbound[] {
  const round = game.round;
  if (round?.state !== 'In play') return [];
  const roundId = game.config!.currentRoundId!;
  const player = new Map(game.roster.map((p) => [p.id, p]));
  return round.ring.flatMap((id) => {
    const target = targetOf(loopOf(round, id), id);
    const owed = (game.participants[id]?.targetSentRotation ?? -1) < round.currentRotation;
    if (!target || !owed || waiting(id) || !player.has(id)) return [];
    const t = player.get(target);
    return [{ playerId: id, roundId, chatId: player.get(id)!.chatId, text: newTargetAlone(t?.name ?? ''), targetRotation: round.currentRotation, photoEntryId: t?.entryId }];
  });
}
