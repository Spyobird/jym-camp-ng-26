import {
  codeRefusedArena,
  codeRefusedDead,
  codeRefusedNoKillPhase,
  codeRefusedNoLink,
  codeRefusedNoRound,
  codeRefusedNotInRound,
  codeRefusedWaiting,
  showMyCodeCaption,
} from '../bot/messages.ts';
import { hitmanOf, loopOf } from './ring.ts';
import type { Game, Outcome } from './round.ts';

// Show my code: the first refusal that fits, else mint a live code for the mint-time Hitman and send its QR.
// The link suits that Hitman: the Portal for a Portal player, the bot for anyone else or none.
// An empty refusal means Show my code is not offered: no reply. The order of refusals 3 to 6 is a default, not in the spec.
export function showMyCode(game: Game, playerId: string, token: string, now: number, botUsername: string | undefined, publicBaseUrl?: string): Outcome {
  const player = game.roster.find((p) => p.id === playerId);
  if (!player) return { refusal: '' };
  const round = game.round;
  if (!round || round.state === 'Ended') return { refusal: codeRefusedNoRound(player.name) };
  const participant = game.participants[playerId];
  if (participant?.state === 'dead') return { refusal: codeRefusedDead() };
  if (round.state !== 'In play') return { refusal: round.state === 'Final arena' ? codeRefusedArena() : codeRefusedNoKillPhase() };
  if (!round.ring.includes(playerId)) {
    return { refusal: participant && participant.state !== 'removed' ? codeRefusedWaiting() : codeRefusedNotInRound() };
  }

  const hitman = hitmanOf(loopOf(round, playerId), playerId) ?? '';
  const onPortal = game.roster.find((p) => p.id === hitman)?.chatId === null;
  if (!(onPortal ? publicBaseUrl : botUsername)) return { refusal: codeRefusedNoLink() };
  const qr = onPortal ? `${publicBaseUrl}/play#scan=${token}` : `https://t.me/${botUsername}?start=${token}`;

  const roundId = game.config!.currentRoundId!;
  return {
    roundId,
    code: { token, owner: playerId, hitman, round: roundId, mintedAt: now, state: 'live' },
    messages: [{ playerId, roundId, chatId: player.chatId, text: showMyCodeCaption(player.name), qr }],
  };
}
