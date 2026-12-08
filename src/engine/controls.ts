import type { Mode, PanelState } from './phase.ts';

type Row = [states: PanelState[], confirmTap: boolean, onlyIn?: Mode];

const ALL: PanelState[] = ['No Round', 'In play', 'Paused', 'Safe period', 'Final arena', 'Wrap-up'];
const RUNNING: PanelState[] = ['In play', 'Paused', 'Safe period', 'Final arena', 'Wrap-up'];

// The spec's Control availability table (Admin panel), the single source for the panel and runCommand.
const TABLE = {
  'Start Round': [['No Round'], true],
  Pause: [['In play', 'Safe period'], false],
  Resume: [['Paused'], false],
  'End Round now': [['In play', 'Paused', 'Safe period', 'Final arena'], true],
  'Close Zone early': [['In play'], false, 'Battle Royale'],
  'Hold Zone': [['In play'], false, 'Battle Royale'],
  'Start Final arena': [['In play'], true, 'Battle Royale'],
  'Undo Start Final arena': [['In play'], false, 'Battle Royale'],
  'HQ entry': [['In play', 'Paused', 'Safe period', 'Wrap-up'], false],
  'Arena death': [['Final arena'], false, 'Battle Royale'],
  'Change puller': [RUNNING, false],
  Revive: [RUNNING, false],
  Returned: [['In play', 'Paused'], false, 'Deathmatch'],
  'Undo Returned': [['In play', 'Paused'], false, 'Deathmatch'],
  'Confirm result': [['Final arena', 'Wrap-up'], true],
  Rename: [ALL, false],
  'Ask again': [ALL, false],
  Remove: [ALL, true],
} satisfies Record<string, Row>;

export type Control = keyof typeof TABLE;

// arenaPending: a Final arena trigger is pending. returnedRotationFired: the Returned player's next Rotation has fired.
export type ControlFacts = { arenaPending: boolean; returnedRotationFired: boolean };

// The controls offered in this state, each with whether it needs a confirm tap.
export function availableControls(state: PanelState, mode: Mode, extra: ControlFacts) {
  const offered: Partial<Record<Control, { confirmTap: boolean }>> = {};
  for (const [control, [states, confirmTap, onlyIn]] of Object.entries(TABLE) as [Control, Row][]) {
    if (!states.includes(state) || (onlyIn && onlyIn !== mode)) continue;
    if (control === 'Undo Start Final arena' && !extra.arenaPending) continue;
    if (control === 'Undo Returned' && state === 'In play' && extra.returnedRotationFired) continue;
    offered[control] = { confirmTap };
  }
  return offered;
}
