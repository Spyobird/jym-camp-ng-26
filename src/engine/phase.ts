export type Mode = 'Deathmatch' | 'Battle Royale';

// Stored round.state values. 'In play' is the spec's Playing phase.
export type RoundState = 'In play' | 'Paused' | 'Safe period' | 'Final arena' | 'Wrap-up' | 'Ended';
export type PanelState = 'No Round' | Exclude<RoundState, 'Ended'>;

export type WrapUpReason = 'time limit' | 'end Round now' | 'last alive';

export type Phase =
  | { state: 'Paused'; pausedFrom: 'In play' | 'Safe period' }
  | { state: 'Wrap-up'; wrapUpReason: WrapUpReason }
  | { state: 'In play' | 'Safe period' | 'Final arena' | 'Ended' };

export type PhaseEvent =
  | 'start'
  | 'pause'
  | 'resume'
  | 'tick'
  | WrapUpReason
  | 'revive reopens' // a Revive brings the Battle Royale living count back to two or more
  | 'confirm result';

export type PhaseContext = { mode: Mode; arenaPending: boolean };

// The phase after the event, or null for a refusal. `phase` is null when there is no Round.
export function nextPhase(phase: Phase | null, event: PhaseEvent, { mode, arenaPending }: PhaseContext): Phase | null {
  const state = phase?.state ?? 'Ended';
  const br = mode === 'Battle Royale';
  switch (event) {
    case 'start':
      return state === 'Ended' ? { state: 'In play' } : null;
    case 'pause':
      return state === 'In play' || state === 'Safe period' ? { state: 'Paused', pausedFrom: state } : null;
    case 'resume':
      return phase?.state === 'Paused' ? { state: phase.pausedFrom } : null;
    case 'tick':
      if (state === 'Safe period') return { state: 'Final arena' };
      if (state === 'In play') return { state: br && arenaPending ? 'Safe period' : 'In play' };
      return null;
    case 'time limit':
      return !br && state === 'In play' ? { state: 'Wrap-up', wrapUpReason: event } : null;
    case 'last alive':
      return br && (state === 'In play' || state === 'Paused' || state === 'Safe period')
        ? { state: 'Wrap-up', wrapUpReason: event }
        : null;
    case 'end Round now':
      return state !== 'Ended' && state !== 'Wrap-up' ? { state: 'Wrap-up', wrapUpReason: event } : null;
    case 'revive reopens':
      return br && phase?.state === 'Wrap-up' && phase.wrapUpReason === 'last alive' ? { state: 'In play' } : null;
    case 'confirm result':
      return state === 'Wrap-up' || state === 'Final arena' ? { state: 'Ended' } : null;
  }
}

export function panelState(phase: Phase | null): PanelState {
  return !phase || phase.state === 'Ended' ? 'No Round' : phase.state;
}
