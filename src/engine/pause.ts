import { backOn, paused, safePeriod } from '../bot/messages.ts';
import { isDeathmatchOver, resumeAnchors, resumeEndsAt, rotationMinutesOf } from './clock.ts';
import { notOffered } from './controls.ts';
import { nextPhase } from './phase.ts';
import { rotationStep, toEach } from './round.ts';
import type { BattleRoyaleSettings, Game, Outcome, Round } from './round.ts';

// Pause (a GM's press): the clock halts, nobody holds a Target, everyone on the Roster is told, the dead included.
export function pause(game: Game, now: number): Outcome {
  const refusal = notOffered(game, 'Pause');
  if (refusal) return { refusal };
  const round = game.round!;
  const phase = nextPhase(round, 'pause', { mode: round.mode, arenaPending: false })!;
  if (isDeathmatchOver(round.endsAt, now)) return { refusal: 'The time limit is up: Wrap-up is about to start.' }; // the driver enters it within a second
  const roundId = game.config!.currentRoundId!;
  return { roundId, round: { ...phase, pausedAt: now }, messages: toEach(game.roster, roundId, paused()) };
}

// Resume from a Pause that interrupted play: a Deathmatch time limit moves by the paused time, then a fresh Rotation.
// From a Safe period started at Rotation n: it restarts as a full Rotation n at now, with no Rotation step, and everyone
// gets the Resume line above the Safe period message. The Final arena is due at the tick after.
export function resume(game: Game, now: number, rng: () => number): Outcome {
  const refusal = notOffered(game, 'Resume');
  if (refusal) return { refusal };
  const round = game.round as Extract<Round, { state: 'Paused' }>; // offered only while Paused
  if (round.pausedFrom === 'Safe period') {
    const roundId = game.config!.currentRoundId!;
    const grid = resumeAnchors('Safe period', round.currentRotation, now);
    const text = `${backOn()}\n${safePeriod((round.settings as BattleRoyaleSettings).arenaName, rotationMinutesOf(round))}`;
    return { roundId, round: { state: 'Safe period', pausedAt: null, ...grid }, messages: toEach(game.roster, roundId, text) };
  }
  const endsAt = round.endsAt === undefined ? {} : { endsAt: resumeEndsAt(round.endsAt, round.pausedAt!, now) };
  return freshRotation(game, { pausedAt: null, ...endsAt }, now, rng);
}

// Back to Playing with a fresh Rotation (Resume, and a Revive that reopens a Battle Royale Wrap-up): the grid re-anchors at
// now and Rotation n + 1 fires at once. writes: the caller's other Round fields.
export function freshRotation(game: Game, writes: Partial<Round>, now: number, rng: () => number): Outcome {
  const round = game.round!;
  const grid = resumeAnchors('In play', round.currentRotation, now);
  const all = { ...writes, state: 'In play' as const, ...grid };
  // rotationStep's guard holds: the stored currentRotation n is below the n + 1 it fires.
  const step = rotationStep({ ...game, round: { ...round, ...all } }, grid.anchorRotation, rng, true);
  if ('refusal' in step) return step;

  const targeted = new Set(step.messages.map((m) => m.playerId));
  const others = game.roster.filter((p) => !targeted.has(p.id));
  return {
    ...step,
    round: { ...all, ...step.round },
    messages: [
      ...step.messages.map((m) => ({ ...m, text: `${backOn()}\n${m.text}` })),
      ...toEach(others, step.roundId, backOn()),
    ],
  };
}
