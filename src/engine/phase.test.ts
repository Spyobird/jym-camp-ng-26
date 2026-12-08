import { expect, it } from 'vitest';
import { nextPhase, panelState } from './phase.ts';
import type { Mode, Phase, PhaseEvent } from './phase.ts';

const DM: Mode = 'Deathmatch';
const BR: Mode = 'Battle Royale';
const playing: Phase = { state: 'In play' };
const safe: Phase = { state: 'Safe period' };
const arena: Phase = { state: 'Final arena' };
const ended: Phase = { state: 'Ended' };
const pausedFromPlay: Phase = { state: 'Paused', pausedFrom: 'In play' };
const pausedFromSafe: Phase = { state: 'Paused', pausedFrom: 'Safe period' };
const wrapUp = (wrapUpReason: 'time limit' | 'end Round now' | 'last alive'): Phase => ({ state: 'Wrap-up', wrapUpReason });

type Row = [from: Phase | null, event: PhaseEvent, mode: Mode, arenaPending: boolean, to: Phase | null];

it.each<Row>([
  // the spec's transition table, row by row
  [null, 'start', DM, false, playing],
  [ended, 'start', BR, false, playing],
  [playing, 'pause', DM, false, pausedFromPlay],
  [safe, 'pause', BR, false, pausedFromSafe],
  [pausedFromPlay, 'resume', DM, false, playing],
  [pausedFromSafe, 'resume', BR, false, safe],
  [playing, 'tick', BR, true, safe],
  [safe, 'tick', BR, false, arena],
  [playing, 'time limit', DM, false, wrapUp('time limit')],
  [playing, 'last alive', BR, false, wrapUp('last alive')],
  [pausedFromPlay, 'last alive', BR, false, wrapUp('last alive')],
  [safe, 'last alive', BR, false, wrapUp('last alive')],
  [playing, 'end Round now', DM, false, wrapUp('end Round now')],
  [pausedFromPlay, 'end Round now', DM, false, wrapUp('end Round now')],
  [safe, 'end Round now', BR, false, wrapUp('end Round now')],
  [arena, 'end Round now', BR, false, wrapUp('end Round now')],
  [wrapUp('last alive'), 'revive reopens', BR, false, playing],
  [wrapUp('time limit'), 'confirm result', DM, false, ended],
  [arena, 'confirm result', BR, false, ended],
  // an ordinary tick keeps play going
  [playing, 'tick', BR, false, playing],
  [playing, 'tick', DM, true, playing],
  // refusals
  [wrapUp('end Round now'), 'pause', DM, false, null],
  [playing, 'resume', DM, false, null],
  [playing, 'confirm result', DM, false, null],
  [wrapUp('time limit'), 'end Round now', DM, false, null],
  [playing, 'start', DM, false, null],
  [wrapUp('last alive'), 'start', BR, false, null],
  [pausedFromPlay, 'tick', DM, false, null],
  [playing, 'time limit', BR, false, null],
  [playing, 'last alive', DM, false, null],
  [arena, 'last alive', BR, false, null],
  [wrapUp('end Round now'), 'revive reopens', BR, false, null],
  [null, 'pause', DM, false, null],
])('%j + %s (%s, pending %s) → %j', (from, event, mode, arenaPending, to) => {
  expect(nextPhase(from, event, { mode, arenaPending })).toEqual(to);
});

it('maps phases to panel state names', () => {
  expect(panelState(null)).toBe('No Round');
  expect(panelState(ended)).toBe('No Round');
  expect(panelState(playing)).toBe('In play');
  expect(panelState(pausedFromSafe)).toBe('Paused');
  expect(panelState(wrapUp('time limit'))).toBe('Wrap-up');
});
