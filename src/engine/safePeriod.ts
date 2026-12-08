import { safePeriod } from '../bot/messages.ts';
import { availableControls } from './controls.ts';
import type { Control } from './controls.ts';
import { countTriggerHolds } from './living.ts';
import { nextPhase, panelState } from './phase.ts';
import type { BattleRoyaleSettings, Game, Outcome, Round } from './round.ts';

// Whether the Rotation step numbered due starts the Safe period: a Battle Royale Round in Playing with the Final arena
// trigger pending (count or button), or the schedule: the last Zone's closing Rotation (moved by Hold and Close early)
// is reached. A collapsed step after an outage counts too (spec Open questions, engine 2, default).
// Engine 3 reading: the Safe period starts on the last Zone's closing tick itself, that closure folded into its message.
export function safePeriodStarts(round: Round, due: number) {
  const last = round.zones?.at(-1);
  const arenaPending = round.arenaRequestedAt != null || (last !== undefined && due >= last.closesOnRotation);
  return nextPhase(round, 'tick', { mode: round.mode, arenaPending })?.state === 'Safe period';
}

// The Safe period's start, in place of the step's Zone events and Targets: every open Zone closes at due with no line of its
// own, the trigger clears, the scoreboard freezes, and everyone on the Roster, NPCs included, gets the one Safe period message.
export function startSafePeriod(game: Game, due: number) {
  const round = game.round!;
  const roundId = game.config!.currentRoundId!;
  const text = safePeriod((round.settings as BattleRoyaleSettings).arenaName);
  return {
    round: {
      state: 'Safe period' as const,
      arenaRequestedAt: null,
      scoreboardFrozen: true,
      ...(round.zones && { zones: round.zones.map((z) => (z.closed === null ? { ...z, closed: due } : z)) }),
    },
    messages: game.roster.map((p) => ({ playerId: p.id, roundId, chatId: p.chatId, text })),
  };
}

const offered = (game: Game, control: Control): Outcome | undefined => {
  const round = game.round;
  const state = panelState(round ?? null);
  const facts = { arenaPending: round?.arenaRequestedAt != null, returnedRotationFired: false };
  return round && availableControls(state, round.mode, facts)[control] ? undefined : { refusal: `Not offered: the Round is ${state}.` };
};

// Start Final arena (a GM's press, confirm tap): sets the pending trigger at once; the Safe period starts at the next tick.
export function startFinalArena(game: Game, now: number): Outcome {
  const refused = offered(game, 'Start Final arena');
  if (refused) return refused;
  if (game.round!.arenaRequestedAt != null) return { refusal: 'The Final arena is already on: the Safe period starts at the next Rotation.' };
  return { roundId: game.config!.currentRoundId!, round: { arenaRequestedAt: now }, messages: [] };
}

// Undo Start Final arena, until the Safe period starts. While the living count is at or below the trigger number the count
// trigger keeps it pending (spec Open questions, engine 12, default).
export function undoStartFinalArena(game: Game): Outcome {
  const refused = offered(game, 'Undo Start Final arena');
  if (refused) return refused;
  if (countTriggerHolds(game.round!, game.participants)) return { refusal: 'The living count is at the trigger number: the Final arena stays on.' };
  return { roundId: game.config!.currentRoundId!, round: { arenaRequestedAt: null }, messages: [] };
}
