import { newTargetAlone } from '../bot/messages.ts';
import type { TelegramMessage } from '../bot/sendQueue.ts';
import { loopOf, targetOf } from './ring.ts';
import type { Game } from './round.ts';

// The re-send after a restart or a failed send (spec, Delivery rules): each ring player's current Target, on a Rotation
// message, to everyone with a Target whose targetSentRotation is below currentRotation, unless waiting(id) (one is
// already queued for them). A Portal player (chatId null) reads theirs from the live state, so is never owed one.
// Only Playing holds Targets.
export function resendTargets(game: Game, waiting: (playerId: string) => boolean): TelegramMessage[] {
  const round = game.round;
  if (round?.state !== 'In play') return [];
  const roundId = game.config!.currentRoundId!;
  const player = new Map(game.roster.map((p) => [p.id, p]));
  return round.ring.flatMap((id) => {
    const target = targetOf(loopOf(round, id), id);
    const owed = (game.participants[id]?.targetSentRotation ?? -1) < round.currentRotation;
    const chatId = player.get(id)?.chatId;
    if (!target || !owed || waiting(id) || chatId == null) return [];
    const t = player.get(target);
    return [{ playerId: id, roundId, chatId, text: newTargetAlone(t?.name ?? ''), targetRotation: round.currentRotation, photoEntryId: t?.entryId }];
  });
}
