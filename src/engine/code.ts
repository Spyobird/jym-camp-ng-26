import {
  codeRefusedArena,
  codeRefusedDead,
  codeRefusedNoKillPhase,
  codeRefusedNoRound,
  codeRefusedNotInRound,
  codeRefusedWaiting,
  showMyCodeCaption,
} from '../bot/messages.ts';
import { hitmanOf } from './ring.ts';
import type { Game, Outcome } from './round.ts';

// Show my code: the first refusal that fits, else mint a live code for the mint-time Hitman and send its QR.
// An empty refusal means Show my code is not offered: no reply. The order of refusals 3 to 6 is a default, not in the spec.
export function showMyCode(game: Game, playerId: string, token: string, now: number, botUsername: string): Outcome {
  const player = game.roster.find((p) => p.id === playerId);
  if (!player || player.awaitingName) return { refusal: '' };
  const round = game.round;
  if (!round || round.state === 'Ended') return { refusal: codeRefusedNoRound(player.name) };
  const participant = game.participants[playerId];
  if (participant?.state === 'dead') return { refusal: codeRefusedDead() };
  if (round.state !== 'In play') return { refusal: round.state === 'Final arena' ? codeRefusedArena() : codeRefusedNoKillPhase() };
  if (!round.ring.includes(playerId)) {
    return { refusal: participant && participant.state !== 'removed' ? codeRefusedWaiting() : codeRefusedNotInRound() };
  }

  const roundId = game.config!.currentRoundId!;
  return {
    roundId,
    code: { token, owner: playerId, hitman: hitmanOf(round.ring, playerId) ?? '', round: roundId, mintedAt: now, state: 'live' },
    messages: [
      { playerId, roundId, chatId: player.chatId, text: showMyCodeCaption(player.name), qr: `https://t.me/${botUsername}?start=${token}` },
    ],
  };
}
