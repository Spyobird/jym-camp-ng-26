import { countdownEnd } from './clock.ts';
import type { Mode } from './phase.ts';
import type { Participant, Round } from './round.ts';

// What the board is computed from: the cached current Round (Ended between Rounds), its participants, every player's name.
export type BoardInput = { round?: Round; participants: Record<string, Participant>; names: Record<string, string> };

// The TV board (spec, TV board). Names appear only with a Kill count: no participant state, death, victim or ring data.
// Times are epoch milliseconds.
export type BoardView = {
  mode: Mode | null; // null before the first Round: the holding screen
  announcement: string | null;
  timerEndsAt: number | null; // the countdown end; null when the clock is stopped
  caption: 'until the next Rotation' | 'clock stopped';
  roundEndsAt: number | null; // Deathmatch In play: counts down
  roundTimeLeft: number | null; // Deathmatch Paused: fixed
  topKills: { name: string; kills: number }[];
  final: boolean;
  serverTime: number;
};

const byKillsThenName = (a: { name: string; kills: number }, b: { name: string; kills: number }) =>
  b.kills - a.kills || a.name.localeCompare(b.name);

// Recorded Kills of every participant with at least one, removed players included.
function ranked({ participants, names }: BoardInput) {
  return Object.entries(participants)
    .filter(([, p]) => p.kills > 0)
    .map(([id, p]) => ({ name: names[id] ?? '', kills: p.kills }))
    .sort(byKillsThenName);
}

// Not in the spec's wording: "Round over. Most Kills: Cal W, 7", naming everyone who shares first place.
function deathmatchResult(kills: { name: string; kills: number }[]) {
  if (!kills.length) return 'Round over. No Kills.';
  const leaders = kills.filter((k) => k.kills === kills[0].kills).map((k) => k.name);
  return `Round over. Most Kills: ${new Intl.ListFormat('en').format(leaders)}, ${kills[0].kills}`;
}

// Battle Royale rows (count alive, Zones, Safe period, Final arena) are added by tickets 35 to 38.
export function boardView(input: BoardInput, now: number): BoardView {
  const { round } = input;
  const kills = ranked(input);
  const running = round?.state === 'In play';
  const dm = round?.mode === 'Deathmatch';
  const announcement =
    round?.state === 'Paused' ? 'PAUSED'
    : round?.state === 'Wrap-up' ? 'Round over, results soon'
    : round?.state === 'Ended' && dm ? deathmatchResult(kills)
    : null;
  return {
    mode: round?.mode ?? null,
    announcement,
    timerEndsAt: running ? countdownEnd(round) : null,
    caption: running ? 'until the next Rotation' : 'clock stopped',
    roundEndsAt: dm && running ? round.endsAt : null,
    roundTimeLeft: dm && round.state === 'Paused' && round.pausedAt !== undefined ? round.endsAt - round.pausedAt : null,
    topKills: kills.slice(0, 8),
    final: round?.state === 'Ended',
    serverTime: now,
  };
}
