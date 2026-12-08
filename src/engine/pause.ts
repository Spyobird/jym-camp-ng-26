import { backOn, paused } from '../bot/messages.ts';
import { resumeAnchors, resumeEndsAt } from './clock.ts';
import { nextPhase, panelState } from './phase.ts';
import { rotationStep } from './round.ts';
import type { Game, Outcome } from './round.ts';

const notOffered = (game: Game): Outcome => ({ refusal: `Not offered: the Round is ${panelState(game.round ?? null)}.` });

// Pause (a GM's press): the clock halts, nobody holds a Target, everyone on the Roster is told, the dead included.
export function pause(game: Game, now: number): Outcome {
  const round = game.round;
  const phase = round && nextPhase(round, 'pause', { mode: round.mode, arenaPending: false });
  if (!phase) return notOffered(game);
  const roundId = game.config!.currentRoundId!;
  return { roundId, round: { ...phase, pausedAt: now }, messages: game.roster.map((p) => ({ playerId: p.id, roundId, chatId: p.chatId, text: paused() })) };
}

// Resume from a Pause that interrupted play: the time limit moves by the paused time, the grid re-anchors at now
// and Rotation n + 1 fires at once. Resume from a Safe period (replayed as Rotation n) is ticket 37's.
export function resume(game: Game, now: number, rng: () => number): Outcome {
  const round = game.round;
  if (round?.state !== 'Paused' || round.pausedFrom !== 'In play' || round.pausedAt == null) return notOffered(game);
  const grid = resumeAnchors(round.pausedFrom, round.currentRotation, now);
  // shortcut: shifts endsAt in either mode; the Battle Royale ticket must skip it if its Round has no endsAt.
  const writes = { state: round.pausedFrom, ...grid, pausedAt: null, endsAt: resumeEndsAt(round.endsAt, round.pausedAt, now) };
  // rotationStep's guard holds: the stored currentRotation n is below the n + 1 it fires.
  const step = rotationStep({ ...game, round: { ...round, ...writes } }, grid.anchorRotation, rng);
  if ('refusal' in step) return step;

  const targeted = new Set(step.messages.map((m) => m.playerId));
  const others = game.roster.filter((p) => !targeted.has(p.id));
  return {
    ...step,
    round: { ...writes, ...step.round },
    messages: [
      ...step.messages.map((m) => ({ ...m, text: `${backOn()}\n${m.text}` })),
      ...others.map((p) => ({ playerId: p.id, roundId: step.roundId, chatId: p.chatId, text: backOn() })),
    ],
  };
}
