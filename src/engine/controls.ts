import { panelState } from './phase.ts';
import type { Mode, PanelState } from './phase.ts';
import type { Game } from './round.ts';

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
  'Undo Start Final arena': [['In play', 'Paused'], false, 'Battle Royale'],
  'HQ entry': [['In play', 'Paused', 'Safe period', 'Wrap-up'], false],
  'Arena death': [['Final arena'], false, 'Battle Royale'],
  'Change puller': [RUNNING, false],
  Revive: [RUNNING, false],
  Returned: [['In play', 'Paused'], false, 'Deathmatch'],
  'Undo Returned': [['In play', 'Paused'], false, 'Deathmatch'],
  'Confirm result': [['Final arena', 'Wrap-up'], true],
  Broadcast: [ALL, true],
  'Bonus Kill': [RUNNING, false],
  'Edit name': [ALL, false],
  'Ask again': [ALL, true],
  Remove: [ALL, true],
} satisfies Record<string, Row>;

export type Control = keyof typeof TABLE;

// arenaPending: a Final arena trigger is pending. countHolds: the living count is at or below the trigger number, so the
// count trigger keeps it pending and it cannot be undone.
export type ControlFacts = { arenaPending: boolean; countHolds?: boolean };

// The controls offered in this state, each with whether it needs a confirm tap.
export function availableControls(state: PanelState, mode: Mode, extra: ControlFacts) {
  const offered: Partial<Record<Control, { confirmTap: boolean }>> = {};
  for (const [control, [states, confirmTap, onlyIn]] of Object.entries(TABLE) as [Control, Row][]) {
    if (!states.includes(state) || (onlyIn && onlyIn !== mode)) continue;
    if (control === 'Start Final arena' && extra.arenaPending) continue;
    if (control === 'Undo Start Final arena' && (!extra.arenaPending || extra.countHolds)) continue;
    offered[control] = { confirmTap };
  }
  return offered;
}

// Why a command's control is refused in the game's current state, or undefined when it is offered.
export function notOffered(game: Game, control: Control): string | undefined {
  const round = game.round;
  const state = panelState(round ?? null);
  const offered = availableControls(state, round?.mode ?? 'Deathmatch', { arenaPending: round?.arenaRequestedAt != null })[control];
  return offered ? undefined : `Not offered: the Round is ${state}.`;
}
