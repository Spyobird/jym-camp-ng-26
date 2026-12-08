import { backOn, paused } from '../bot/messages.ts';
import { isDeathmatchOver, resumeAnchors, resumeEndsAt } from './clock.ts';
import { nextPhase, panelState } from './phase.ts';
import { rotationStep } from './round.ts';
import type { Game, Outcome, Round } from './round.ts';

const notOffered = (game: Game): Outcome => ({ refusal: `Not offered: the Round is ${panelState(game.round ?? null)}.` });

// Pause (a GM's press): the clock halts, nobody holds a Target, everyone on the Roster is told, the dead included.
export function pause(game: Game, now: number): Outcome {
  const round = game.round;
  const phase = round && nextPhase(round, 'pause', { mode: round.mode, arenaPending: false });
  if (!phase) return notOffered(game);
  if (isDeathmatchOver(round.endsAt, now)) return { refusal: 'The time limit is up: Wrap-up is about to start.' }; // the driver enters it within a second
  const roundId = game.config!.currentRoundId!;
  return { roundId, round: { ...phase, pausedAt: now }, messages: game.roster.map((p) => ({ playerId: p.id, roundId, chatId: p.chatId, text: paused() })) };
}

// Resume from a Pause that interrupted play: a Deathmatch time limit moves by the paused time, then a fresh Rotation.
// From a Safe period started at Rotation n: it restarts as a full Rotation n at now, with no Rotation step, and everyone
// gets the Resume message only (spec Open questions, bot 14, default). The Final arena is due at the tick after.
export function resume(game: Game, now: number, rng: () => number): Outcome {
  const round = game.round;
  if (round?.state !== 'Paused' || round.pausedAt == null) return notOffered(game);
  if (round.pausedFrom === 'Safe period') {
    const roundId = game.config!.currentRoundId!;
    const grid = resumeAnchors('Safe period', round.currentRotation, now);
    return { roundId, round: { state: 'Safe period', pausedAt: null, ...grid }, messages: game.roster.map((p) => ({ playerId: p.id, roundId, chatId: p.chatId, text: backOn() })) };
  }
  const endsAt = round.endsAt === undefined ? {} : { endsAt: resumeEndsAt(round.endsAt, round.pausedAt, now) };
  return freshRotation(game, { pausedAt: null, ...endsAt }, now, rng);
}

// Back to Playing with a fresh Rotation (Resume, and a Revive that reopens a Battle Royale Wrap-up): the grid re-anchors at
// now and Rotation n + 1 fires at once. writes: the caller's other Round fields.
export function freshRotation(game: Game, writes: Partial<Round>, now: number, rng: () => number): Outcome {
  const round = game.round!;
  const grid = resumeAnchors('In play', round.currentRotation, now);
  const all = { ...writes, state: 'In play' as const, ...grid };
  // rotationStep's guard holds: the stored currentRotation n is below the n + 1 it fires.
  const step = rotationStep({ ...game, round: { ...round, ...all } }, grid.anchorRotation, rng);
  if ('refusal' in step) return step;

  const targeted = new Set(step.messages.map((m) => m.playerId));
  const others = game.roster.filter((p) => !targeted.has(p.id));
  return {
    ...step,
    round: { ...all, ...step.round },
    messages: [
      ...step.messages.map((m) => ({ ...m, text: `${backOn()}\n${m.text}` })),
      ...others.map((p) => ({ playerId: p.id, roundId: step.roundId, chatId: p.chatId, text: backOn() })),
    ],
  };
}
