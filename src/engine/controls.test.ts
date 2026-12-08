import { describe, expect, it } from 'vitest';
import { availableControls } from './controls.ts';
import type { Mode, PanelState } from './phase.ts';

const CONFIRM_TAP = ['Start Round', 'End Round now', 'Start Final arena', 'Confirm result', 'Ask again', 'Remove'];
const ROSTER = ['Edit name', 'Ask again', 'Remove'];

// Every cell of the spec's table, written out per mode, with no Final arena trigger pending.
const EXPECTED: Record<Mode, Record<PanelState, string[]>> = {
  'Battle Royale': {
    'No Round': ['Start Round', ...ROSTER],
    'In play': [
      'Pause', 'End Round now', 'Close Zone early', 'Hold Zone', 'Start Final arena', 'HQ entry', 'Change puller', 'Revive', ...ROSTER,
    ],
    Paused: ['Resume', 'End Round now', 'HQ entry', 'Change puller', 'Revive', ...ROSTER],
    'Safe period': ['Pause', 'End Round now', 'HQ entry', 'Change puller', 'Revive', ...ROSTER],
    'Final arena': ['End Round now', 'Arena death', 'Change puller', 'Revive', 'Confirm result', ...ROSTER],
    'Wrap-up': ['HQ entry', 'Change puller', 'Revive', 'Confirm result', ...ROSTER],
  },
  Deathmatch: {
    'No Round': ['Start Round', ...ROSTER],
    'In play': ['Pause', 'End Round now', 'HQ entry', 'Change puller', 'Revive', 'Returned', 'Undo Returned', ...ROSTER],
    Paused: ['Resume', 'End Round now', 'HQ entry', 'Change puller', 'Revive', 'Returned', 'Undo Returned', ...ROSTER],
    'Safe period': ['Pause', 'End Round now', 'HQ entry', 'Change puller', 'Revive', ...ROSTER],
    'Final arena': ['End Round now', 'Change puller', 'Revive', 'Confirm result', ...ROSTER],
    'Wrap-up': ['HQ entry', 'Change puller', 'Revive', 'Confirm result', ...ROSTER],
  },
};

const shown = { arenaPending: false };

describe.each(['Battle Royale', 'Deathmatch'] as const)('%s', (mode) => {
  it.each(Object.keys(EXPECTED[mode]) as PanelState[])('%s', (state) => {
    const offered = availableControls(state, mode, shown);
    expect(Object.keys(offered).sort()).toEqual([...EXPECTED[mode][state]].sort());
    for (const [control, { confirmTap }] of Object.entries(offered)) {
      expect(confirmTap, control).toBe(CONFIRM_TAP.includes(control));
    }
  });
});

it('Undo Start Final arena only while a trigger is pending that the living count does not hold; Start Final arena only while none is', () => {
  const offered = (facts: { arenaPending: boolean; countHolds?: boolean }) =>
    Object.keys(availableControls('In play', 'Battle Royale', facts)).filter((c) => c.includes('Final arena'));
  expect(offered({ arenaPending: false })).toEqual(['Start Final arena']);
  expect(offered({ arenaPending: true })).toEqual(['Undo Start Final arena']);
  expect(offered({ arenaPending: true, countHolds: true })).toEqual([]);
});
