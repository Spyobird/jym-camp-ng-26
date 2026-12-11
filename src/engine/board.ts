import { safePeriod } from '../bot/messages.ts';
import { countdownEnd, rotationMinutesOf } from './clock.ts';
import { killsOf } from './death.ts';
import { livingCount } from './living.ts';
import type { Mode } from './phase.ts';
import type { BattleRoyaleSettings, Death, Participant, Round, ZoneState } from './round.ts';

// What the board is computed from: the cached current Round (Ended between Rounds), its participants and deaths,
// every player's name.
export type BoardInput = { round?: Round; participants: Record<string, Participant>; deaths?: Record<string, Death>; names: Record<string, string> };

// The TV board (spec, TV board). Names appear only with a Kill count: no participant state, death, victim or ring data.
// Times are epoch milliseconds.
export type BoardView = {
  mode: Mode | null; // null before the first Round: the holding screen
  zones: { name: string; closed: boolean; next: boolean }[] | null; // Battle Royale: the Zone list in order
  announcement: string | null;
  timerEndsAt: number | null; // the countdown end; null when the clock is stopped
  caption: 'until the next Rotation' | 'until the Final arena' | 'clock stopped';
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

// The Zone announcement of the current Rotation, from the Rotation numbers stored at each warning and closure, so it clears
// at the next tick: "Field is CLOSED. Still open: Hall", then "Hall closes at the next Rotation".
function zoneAnnouncement(round: Round) {
  const zones = round.zones ?? [];
  const names = (keep: (z: ZoneState) => boolean) => zones.filter(keep).map((z) => z.name);
  const list = (n: string[]) => new Intl.ListFormat('en').format(n);
  const closed = names((z) => z.closed === round.currentRotation);
  const open = names((z) => z.closed === null);
  const warned = names((z) => z.closed === null && z.warned === round.currentRotation);
  const parts = [
    closed.length && `${list(closed)} ${closed.length > 1 ? 'are' : 'is'} CLOSED. ${open.length ? `Still open: ${open.join(', ')}` : 'No Zones left open'}`,
    warned.length && `${list(warned)} ${warned.length > 1 ? 'close' : 'closes'} at the next Rotation`,
  ].filter(Boolean);
  return parts.length ? parts.join('. ') : null;
}

// In the Final arena the clock is stopped and the survivors are only counted (countAlive), never named.
export function boardView(input: BoardInput, now: number): BoardView {
  const { round } = input;
  const kills = ranked(input);
  const running = round?.state === 'In play';
  const safe = round?.state === 'Safe period';
  const dm = round?.mode === 'Deathmatch';
  const announcement =
    round?.state === 'Paused' ? 'PAUSED'
    : round?.state === 'Wrap-up' ? 'Round over, results soon'
    : round?.state === 'Ended' ? (dm ? deathmatchResult(kills) : battleRoyaleResult(input))
    : running ? zoneAnnouncement(round)
    : safe ? safePeriod((round.settings as BattleRoyaleSettings).arenaName, rotationMinutesOf(round)).replace(/^⚠️ /, '') // the bot's line without its emoji
    : round?.state === 'Final arena' ? `Final arena: ${(round.settings as BattleRoyaleSettings).arenaName}, no Targets`
    : null;
  return {
    mode: round?.mode ?? null,
    // next: the next Zone to close, highlighted while its warning is out.
    zones: round?.zones?.map((z) => ({ name: z.name, closed: z.closed !== null, next: z.closed === null && z.warned !== null })) ?? null,
    announcement,
    timerEndsAt: running || safe ? countdownEnd(round) : null,
    caption: running ? 'until the next Rotation' : safe ? 'until the Final arena' : 'clock stopped',
    roundEndsAt: dm && running ? round.endsAt! : null,
    roundTimeLeft: dm && round.state === 'Paused' && round.pausedAt != null ? round.endsAt! - round.pausedAt : null,
    // In Battle Royale only Start makes participants, so their number is the count In ring at Start.
    countAlive: round?.mode === 'Battle Royale' && round.state !== 'Ended' ? `${livingCount(input.participants)} of ${Object.keys(input.participants).length} alive` : null,
    topKills: kills.slice(0, 8),
    final: round?.state === 'Ended' || !!round?.scoreboardFrozen,
    serverTime: now,
  };
}
