import { countdownEnd } from './clock.ts';
import { killsOf } from './death.ts';
import { livingCount } from './living.ts';
import type { Mode } from './phase.ts';
import type { Death, Participant, Round } from './round.ts';

// What the board is computed from: the cached current Round (Ended between Rounds), its participants and deaths,
// every player's name.
export type BoardInput = { round?: Round; participants: Record<string, Participant>; deaths?: Record<string, Death>; names: Record<string, string> };

// The TV board (spec, TV board). Names appear only with a Kill count: no participant state, death, victim or ring data.
// Times are epoch milliseconds.
export type BoardView = {
  mode: Mode | null; // null before the first Round: the holding screen
  announcement: string | null;
  timerEndsAt: number | null; // the countdown end; null when the clock is stopped
  caption: 'until the next Rotation' | 'clock stopped';
  roundEndsAt: number | null; // Deathmatch In play: counts down
  roundTimeLeft: number | null; // Deathmatch Paused: fixed
  countAlive: string | null; // Battle Royale until Ended: "23 of 40 alive", of the players In ring at Start
  topKills: { name: string; kills: number }[];
  final: boolean;
  serverTime: number;
};

const byKillsThenName = (a: { name: string; kills: number }, b: { name: string; kills: number }) =>
  b.kills - a.kills || a.name.localeCompare(b.name);

// Recorded Kills of everyone with at least one: participants, removed ones included, and credited pullers Not in
// this Round, counted as rankDeathmatch counts them.
function ranked(input: BoardInput) {
  const pullers = Object.values(input.deaths ?? {}).flatMap((d) => (d.pullerId ? [d.pullerId] : []));
  return [...new Set([...Object.keys(input.participants), ...pullers])]
    .map((id) => ({ name: input.names[id] ?? '', kills: killsOf(input, id) }))
    .filter((k) => k.kills > 0)
    .sort(byKillsThenName);
}

// Not in the spec's wording: "Round over. Most Kills: Cal W, 7", naming everyone who shares first place.
function deathmatchResult(kills: { name: string; kills: number }[]) {
  if (!kills.length) return 'Round over. No Kills.';
  const leaders = kills.filter((k) => k.kills === kills[0].kills).map((k) => k.name);
  return `Round over. Most Kills: ${new Intl.ListFormat('en').format(leaders)}, ${kills[0].kills}`;
}

// The Battle Royale result: the winner's name, or no winner after End Round now.
const battleRoyaleResult = (input: BoardInput) => {
  const result = input.round?.result;
  const winnerId = result && !Array.isArray(result) ? result.winnerId : null;
  return winnerId ? `Round over. Last one standing: ${input.names[winnerId] ?? ''}.` : 'Round over. Called early, no winner.';
};

// Battle Royale rows (Zones, Safe period, Final arena) are added by tickets 36 to 38.
export function boardView(input: BoardInput, now: number): BoardView {
  const { round } = input;
  const kills = ranked(input);
  const running = round?.state === 'In play';
  const dm = round?.mode === 'Deathmatch';
  const announcement =
    round?.state === 'Paused' ? 'PAUSED'
    : round?.state === 'Wrap-up' ? 'Round over, results soon'
    : round?.state === 'Ended' ? (dm ? deathmatchResult(kills) : battleRoyaleResult(input))
    : null;
  return {
    mode: round?.mode ?? null,
    announcement,
    timerEndsAt: running ? countdownEnd(round) : null,
    caption: running ? 'until the next Rotation' : 'clock stopped',
    roundEndsAt: dm && running ? round.endsAt! : null,
    roundTimeLeft: dm && round.state === 'Paused' && round.pausedAt != null ? round.endsAt! - round.pausedAt : null,
    // In Battle Royale only Start makes participants, so their number is the count In ring at Start.
    countAlive: round?.mode === 'Battle Royale' && round.state !== 'Ended' ? `${livingCount(input.participants)} of ${Object.keys(input.participants).length} alive` : null,
    topKills: kills.slice(0, 8),
    final: round?.state === 'Ended',
    serverTime: now,
  };
}
