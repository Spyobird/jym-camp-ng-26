import type { RoundState } from './phase.ts';

// Times are epoch milliseconds.
export const ROTATION_MS = 5 * 60 * 1000;

export type Grid = { anchorAt: number; anchorRotation: number };

export function dueIndex(grid: Grid, now: number) {
  return grid.anchorRotation + Math.floor((now - grid.anchorAt) / ROTATION_MS);
}

export function tickTime(grid: Grid, rotation: number) {
  return grid.anchorAt + (rotation - grid.anchorRotation) * ROTATION_MS;
}

// What the Round bar and the board count down to.
export function countdownEnd(round: Grid & { currentRotation: number }) {
  return tickTime(round, round.currentRotation + 1);
}

// The Rotation to fire now, or null. Missed Rotations collapse: only dueIndex(now) is returned.
export function dueTick(round: Grid & { currentRotation: number; state: RoundState }, now: number) {
  if (round.state !== 'In play' && round.state !== 'Safe period') return null;
  const due = dueIndex(round, now);
  return due > round.currentRotation ? due : null;
}

// Pauses are added later, on each Resume.
export function deathmatchEndsAt(startedAt: number, timeLimitMinutes: number) {
  return startedAt + timeLimitMinutes * 60 * 1000;
}

// A Round with no endsAt (Battle Royale) is never over by time.
export function isDeathmatchOver(endsAt: number | undefined, now: number) {
  return endsAt !== undefined && now >= endsAt;
}

// No tick fires at or after a Deathmatch endsAt; Battle Royale has none.
export function tickMayFire(round: Grid & { endsAt?: number }, rotation: number) {
  return round.endsAt === undefined || tickTime(round, rotation) < round.endsAt;
}

// The Resume numbering reading (spec Open questions, engine 1) lives only here.
// Also used by a Revive that reopens a Battle Royale Wrap-up, as from 'In play'.
// Paused from play: Rotation n + 1 fires at once. Paused from a Safe period: it replays as Rotation n, no reshuffle.
export function resumeAnchors(pausedFrom: 'In play' | 'Safe period', currentRotation: number, now: number): Grid {
  return { anchorAt: now, anchorRotation: pausedFrom === 'In play' ? currentRotation + 1 : currentRotation };
}

export function resumeEndsAt(endsAt: number, pausedAt: number, now: number) {
  return endsAt + (now - pausedAt);
}
