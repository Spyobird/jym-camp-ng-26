import { wrapUp } from '../bot/messages.ts';
import { nextPhase } from './phase.ts';
import type { Game, Outcome, Participant } from './round.ts';

// The Battle Royale living count: players In ring or Waiting. A Not in this Round player has no participant, or a removed one.
export const isLiving = (p: Participant) => p.state === 'alive' || p.state === 'waiting';
export const livingCount = (participants: Record<string, Participant>) => Object.values(participants).filter(isLiving).length;

// The participants as they will be once an outcome's participant writes are merged.
export const afterWrites = (game: Game, writes: Record<string, Partial<Participant>> = {}): Record<string, Participant> =>
  Object.fromEntries(Object.entries(game.participants).map(([id, p]) => [id, { ...p, ...writes[id] }]));

// After a write that lowers the living count (a death by scan, HQ entry, a Remove): a Battle Royale Round in Playing, Paused
// or Safe period left with one living player enters Wrap-up (last alive) in the same write, a pending Final arena trigger
// included, and everyone still on the Roster gets the Wrap-up message. In the Final arena play goes on.
export function stopAtLastAlive(game: Game, outcome: Outcome): Outcome {
  const round = game.round;
  const phase = round && nextPhase(round, 'last alive', { mode: round.mode, arenaPending: false });
  if ('refusal' in outcome || !phase || livingCount(afterWrites(game, outcome.participants)) > 1) return outcome;
  const everyone = game.roster.filter((p) => outcome.players?.[p.id]?.onRoster !== false);
  return {
    ...outcome,
    round: { ...outcome.round, ...phase, ...(round.state === 'Paused' ? { pausedAt: null } : {}) },
    messages: [...outcome.messages, ...everyone.map((p) => ({ playerId: p.id, roundId: outcome.roundId, chatId: p.chatId, text: wrapUp() }))],
  };
}
