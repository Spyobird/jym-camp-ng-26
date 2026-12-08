import { describe, expect, it } from 'vitest';
import {
  ROTATION_MS,
  countdownEnd,
  deathmatchEndsAt,
  dueIndex,
  dueTick,
  isDeathmatchOver,
  resumeAnchors,
  resumeEndsAt,
  tickMayFire,
  tickTime,
} from './clock.ts';
import type { RoundState } from './phase.ts';

const T0 = Date.UTC(2026, 11, 8, 20, 0);
const MIN = 60 * 1000;
const grid = { anchorAt: T0, anchorRotation: 3 };

describe('grid', () => {
  it('dueIndex around tick boundaries with a non-zero anchorRotation', () => {
    expect(dueIndex(grid, T0 - 1)).toBe(2);
    expect(dueIndex(grid, T0)).toBe(3);
    expect(dueIndex(grid, T0 + ROTATION_MS - 1)).toBe(3);
    expect(dueIndex(grid, T0 + ROTATION_MS)).toBe(4);
    expect(dueIndex(grid, T0 + ROTATION_MS + 1)).toBe(4);
  });

  it('tickTime', () => {
    expect(tickTime(grid, 3)).toBe(T0);
    expect(tickTime(grid, 4)).toBe(T0 + 5 * MIN);
    expect(tickTime(grid, 2)).toBe(T0 - 5 * MIN);
  });

  it('counts down to tickTime(currentRotation + 1)', () => {
    expect(countdownEnd({ ...grid, currentRotation: 5 })).toBe(tickTime(grid, 6));
    expect(countdownEnd({ ...grid, currentRotation: 5 })).toBe(T0 + 15 * MIN);
  });
});

describe('dueTick', () => {
  const round = (state: RoundState) => ({ ...grid, currentRotation: 3, state });

  it('reports nothing before the next boundary, then the next Rotation', () => {
    expect(dueTick(round('In play'), T0 + ROTATION_MS - 1)).toBeNull();
    expect(dueTick(round('In play'), T0 + ROTATION_MS)).toBe(4);
    expect(dueTick(round('Safe period'), T0 + ROTATION_MS)).toBe(4);
  });

  it('collapses three missed Rotations into one tick numbered dueIndex(now)', () => {
    const now = T0 + 4 * ROTATION_MS + 1; // 4, 5 and 6 missed
    expect(dueIndex(grid, now)).toBe(7);
    expect(dueTick(round('In play'), now)).toBe(7);
  });

  it.each(['Paused', 'Final arena', 'Wrap-up', 'Ended'] as const)('no tick is due in %s', (state) => {
    expect(dueTick(round(state), T0 + 4 * ROTATION_MS)).toBeNull();
  });
});

describe('Deathmatch end', () => {
  const endsAt = deathmatchEndsAt(T0, 45);

  it('isDeathmatchOver at endsAt - 1 ms, endsAt and after', () => {
    expect(endsAt).toBe(T0 + 45 * MIN);
    expect(isDeathmatchOver(endsAt, endsAt - 1)).toBe(false);
    expect(isDeathmatchOver(endsAt, endsAt)).toBe(true);
    expect(isDeathmatchOver(endsAt, endsAt + 1)).toBe(true);
  });

  it('a tick at endsAt (45-minute limit, Rotation 9) does not fire', () => {
    const round = { anchorAt: T0, anchorRotation: 0, endsAt };
    expect(tickTime(round, 9)).toBe(endsAt);
    expect(tickMayFire(round, 9)).toBe(false);
    expect(tickMayFire(round, 8)).toBe(true);
    expect(tickMayFire({ anchorAt: T0, anchorRotation: 0 }, 9)).toBe(true);
  });
});

describe('Resume', () => {
  const S = T0 + 12 * MIN;
  const R = S + 7 * MIN + 30 * 1000;

  it('from Playing: anchorAt = R, anchorRotation = n + 1, endsAt moved by R - S', () => {
    expect(resumeAnchors('In play', 4, R)).toEqual({ anchorAt: R, anchorRotation: 5 });
    expect(resumeEndsAt(T0 + 45 * MIN, S, R)).toBe(T0 + 45 * MIN + (R - S));
  });

  it('from a Safe period: anchorAt = R, anchorRotation = n', () => {
    expect(resumeAnchors('Safe period', 4, R)).toEqual({ anchorAt: R, anchorRotation: 4 });
  });
});
