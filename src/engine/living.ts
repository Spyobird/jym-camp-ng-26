import { wrapUp } from '../bot/messages.ts';
import { nextPhase } from './phase.ts';
import type { BattleRoyaleSettings, Game, Outcome, Participant, Round } from './round.ts';

// The Battle Royale living count: players In ring or Waiting. A Not in this Round player has no participant, or a removed one.
export const isLiving = (p: Participant) => p.state === 'alive' || p.state === 'waiting';
export const livingCount = (participants: Record<string, Participant>) => Object.values(participants).filter(isLiving).length;

// The participants as they will be once an outcome's participant writes are merged.
export const afterWrites = (game: Game, writes: Record<string, Partial<Participant>> = {}): Record<string, Participant> =>
  Object.fromEntries(Object.entries(game.participants).map(([id, p]) => [id, { ...p, ...writes[id] }]));

// The Final arena count trigger's condition: a Battle Royale living count at or below the trigger number.
export const countTriggerHolds = (round: Round, participants: Record<string, Participant>) =>
  round.mode === 'Battle Royale' && livingCount(participants) <= (round.settings as BattleRoyaleSettings).arenaTriggerCount;

// After a write that may lower the living count (a death by scan, HQ entry, a Remove), at now. Before the Safe period, a drop
// to or below the trigger number sets the pending Final arena trigger at once. A Battle Royale Round in Playing, Paused or
// Safe period left with one living player enters Wrap-up (last alive) in the same write, a pending Final arena trigger
// included, and everyone still on the Roster gets the Wrap-up message. In the Final arena play goes on.
export function stopAtLastAlive(game: Game, written: Outcome, now: number): Outcome {
  const round = game.round;
  if ('refusal' in written || !round) return written;
  const participants = afterWrites(game, written.participants);
  const living = livingCount(participants);
  const beforeSafePeriod = round.state === 'In play' || (round.state === 'Paused' && round.pausedFrom === 'In play');
  const trigger = beforeSafePeriod && round.arenaRequestedAt == null && living < livingCount(game.participants) && countTriggerHolds(round, participants);
  const outcome = trigger ? { ...written, round: { ...written.round, arenaRequestedAt: now } } : written;
  const phase = nextPhase(round, 'last alive', { mode: round.mode, arenaPending: false });
  if (!phase || living > 1) return outcome;
  const everyone = game.roster.filter((p) => outcome.players?.[p.id]?.onRoster !== false);
  return {
    ...outcome,
    round: { ...outcome.round, ...phase, ...(round.state === 'Paused' ? { pausedAt: null } : {}) },
    messages: [...outcome.messages, ...everyone.map((p) => ({ playerId: p.id, roundId: outcome.roundId, chatId: p.chatId, text: wrapUp() }))],
  };
}
