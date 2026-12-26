import { broadcastMessage } from '../bot/messages.ts';
import { notOffered } from './controls.ts';
import { toEach } from './round.ts';
import type { Game, Outcome } from './round.ts';

export const MAX_BROADCAST = 4000; // Telegram's limit is 4096, with room for the first line

// Broadcast: the GM's text to everyone on the Roster, in any state, dead players, NPCs and players not in the Round too.
export function broadcast(game: Game, text: string): Outcome {
  const refusal = notOffered(game, 'Broadcast');
  if (refusal) return { refusal };
  if (!text.trim()) return { refusal: 'Type a message first.' };
  if (text.length > MAX_BROADCAST) return { refusal: `The message is over ${MAX_BROADCAST} characters.` };
  const roundId = game.config?.currentRoundId ?? '';
  return { roundId, messages: toEach(game.roster, roundId, broadcastMessage(text)) };
}
