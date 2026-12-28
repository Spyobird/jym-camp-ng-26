import type { Outbound } from '../bot/sendQueue.ts';
import type { Player } from '../store/players.ts';
import type { Entry } from '../store/namelist.ts';
import { newTarget, newTargetAlone, roundStartDeathmatch } from '../bot/messages.ts';
import { DEFAULT_ROTATION_MINUTES, deathmatchEndsAt, rotationMinutesOf, rotationRefusal } from './clock.ts';
import { notOffered } from './controls.ts';
import { panelState } from './phase.ts';
import type { Mode, Phase } from './phase.ts';
import { drawRing, loopOf, newAssignments, targetOf, updateRecentHitmen } from './ring.ts';
import type { RecentHitman } from './ring.ts';
import { startArena } from './finalArena.ts';
import { safePeriodStarts, startSafePeriod } from './safePeriod.ts';
import { withZoneLines, zoneStep } from './zones.ts';

// Deathmatch settings. The Top ring (ticket 49): its size (0 or missing: off) and the ring size from which it splits off.
export type DeathmatchSettings = { timeLimitMinutes: number; rotationMinutes?: number; topRingSize?: number; topRingSplitAt?: number };

// Battle Royale settings: Zones in list order, the living count that triggers the Final arena, the arena's name.
// rotationMinutes: the Rotation length, in both modes' settings; absent only on a Round stored before it was a setting.
export type BattleRoyaleSettings = { zones: { name: string; closesOnRotation: number }[]; arenaTriggerCount: number; arenaName: string; rotationMinutes?: number };

// round.zones, in list order: the effective closing Rotation (moved by Close early and Hold), and the Rotation numbers the
// Zone was warned and closed on (null: not yet). A Hold clears warned, so the Zone is warned again.
export type ZoneState = { name: string; closesOnRotation: number; warned: number | null; closed: number | null };

// rounds/{roundId} (spec, Proposed data model). Times are epoch milliseconds.
export type Round = Phase & {
  mode: Mode;
  settings: DeathmatchSettings | BattleRoyaleSettings;
  startedAt: number;
  endsAt?: number; // Deathmatch only
  anchorAt: number;
  anchorRotation: number;
  currentRotation: number;
  pausedAt?: number | null; // set while Paused (ticket 31); null once cleared
  ring: string[];
  topCount?: number; // Deathmatch: how many leading ids of ring are the Top ring (0 or missing: one loop)
  zones?: ZoneState[]; // Battle Royale only
  arenaRequestedAt?: number | null; // Battle Royale: the pending Final arena trigger (count or button); null once cleared
  scoreboardFrozen?: boolean; // set when the Safe period starts: the board marks Top Kills "final"
  result?: ResultLine[] | { winnerId: string | null }; // fixed at Confirm result: the Deathmatch ranking, or the Battle Royale winner (null: none)
};

// One player's place in a Deathmatch result: most Kills first; equal Kills share a position, the next skips (1, 2, 2, 4).
export type ResultLine = { playerId: string; name: string; kills: number; position: number };

// rounds/{roundId}/participants/{playerId}. In ring exactly when the id is in round.ring.
export type Participant = {
  state: 'alive' | 'dead' | 'waiting' | 'removed';
  kills: number;
  recentHitmen: RecentHitman[];
  returnedAt?: number | null; // Deathmatch: set by Returned, cleared by its undo (ticket 29)
  targetSentRotation?: number; // written by the send queue on delivery
};

// config/current. currentRoundId is null between Rounds; lastRoundId is the last Ended Round, for its result.
export type Config = {
  currentRoundId?: string | null;
  lastRoundId?: string;
  lastSettings?: { Deathmatch?: DeathmatchSettings; 'Battle Royale'?: BattleRoyaleSettings };
};

// What every command is given, read in its transaction: the current Round (possibly Ended), its participants, the Roster.
// names: every player's name, on the Roster or not (a removed player keeps their place in the result).
export type Game = {
  config?: Config;
  round?: Round;
  participants: Record<string, Participant>;
  roster: { id: string; name: string; chatId: number | null; entryId?: string }[]; // chatId: null for a Portal player; entryId: the claimed Namelist entry
  names?: Record<string, string>;
  deaths?: Record<string, Death>; // the Round's death records by id
  code?: Code; // the code looked up by the token passed to runCommand, if it exists
};

// codes/{token}. hitman is the mint-time Hitman, '' for a player alone in the ring.
export type Code = { token: string; owner: string; hitman: string; round: string; mintedAt: number; state: 'live' | 'cancelled' | 'used' };

// rounds/{roundId}/deaths/{deathId}. pullerId is null for no Kill.
export type Death = { playerId: string; pullerId: string | null; source: 'scan' | 'HQ' | 'arena'; recordedAt: number; rotation: number };

// A refusal writes nothing, but may still send messages (a scan refusal tells both phones). Otherwise the writes are
// merged into rounds/{roundId}, its participants, deaths and config/current, the code is written (a new live code
// cancels the owner's earlier live codes), and the messages go out after the commit.
export type Outcome =
  | { refusal: string; messages?: Outbound[] }
  | {
      roundId: string;
      round?: Partial<Round>;
      participants?: Record<string, Partial<Participant>>;
      deaths?: Record<string, Death | null>; // null deletes the record (Revive)
      config?: Config;
      code?: Code;
      players?: Record<string, Partial<Player>>; // merged into players/{id} (Remove)
      namelist?: Record<string, Partial<Entry>>; // merged into namelist/{id}; written only, never read by a command
      messages: Outbound[];
    };

export type Command = (game: Game) => Outcome;

// One message, the same text, to each of these players (the Roster, or part of it).
export function toEach(players: Game['roster'], roundId: string, text: string): Outbound[] {
  return players.map((p) => ({ playerId: p.id, roundId, chatId: p.chatId, text }));
}

// Start Round in Deathmatch: Rotation zero fires at once. A missing Top ring size is off; the threshold is ignored when off.
export function startDeathmatch(game: Game, settings: DeathmatchSettings, now: number, rng: () => number): Outcome {
  const { timeLimitMinutes, rotationMinutes = DEFAULT_ROTATION_MINUTES, topRingSize = 0, topRingSplitAt } = settings;
  // A limit no longer than one Rotation would never deal a second Target; one that is not a multiple is allowed.
  const invalid =
    rotationRefusal(rotationMinutes) ??
    (!Number.isInteger(timeLimitMinutes) || timeLimitMinutes <= 0 ? 'The time limit must be a whole number of minutes above zero.'
    : timeLimitMinutes <= rotationMinutes ? 'The time limit must be longer than the Rotation length.'
    : !(Number.isInteger(topRingSize) && (topRingSize === 0 || topRingSize >= 2)) ? 'The Top ring size must be 0 (off) or a whole number of 2 or more.'
    : topRingSize > 0 && !(Number.isInteger(topRingSplitAt) && topRingSplitAt! >= topRingSize + 2)
      ? `The split threshold must be a whole number of at least ${topRingSize + 2}, the Top ring size plus 2.`
    : undefined);
  const startText = (target: string) => roundStartDeathmatch(timeLimitMinutes, target, rotationMinutes);
  const outcome = startRound(game, 'Deathmatch', { ...settings, rotationMinutes }, invalid, startText, now, rng);
  return 'refusal' in outcome ? outcome : { ...outcome, round: { ...outcome.round, endsAt: deathmatchEndsAt(now, timeLimitMinutes) } };
}

// Start Round in either mode, once the mode's settings are checked (invalid: the reason they fail): every Roster player
// In ring, alive with zero Kills, a fresh random ring, and Rotation zero at once with each player's first Target.
export function startRound(
  game: Game,
  mode: Mode,
  settings: Round['settings'],
  invalid: string | undefined,
  startText: (target: string) => string,
  now: number,
  rng: () => number,
): Outcome {
  if (notOffered(game, 'Start Round')) {
    return { refusal: `A Round is already running (${panelState(game.round ?? null)}). Start is refused until its result is confirmed.` };
  }
  if (game.roster.length < 2) return { refusal: `Start needs at least two players on the Roster; it has ${game.roster.length}.` };
  if (invalid) return { refusal: invalid };

  const roundId = new Date(now).toISOString();
  const player = new Map(game.roster.map((p) => [p.id, p]));
  const top = topRingOf({ mode, settings });
  const { ring, topCount } = drawRing([...player.keys()], () => 0, top, {}, rng);
  const participants: Record<string, Participant> = {};
  for (const id of ring) participants[id] = { state: 'alive', kills: 0, recentHitmen: [] };
  const messages: Outbound[] = [];
  for (const { hitmanId, targetId } of assignments({ ring, topCount }, 0)) {
    participants[targetId].recentHitmen = updateRecentHitmen([], hitmanId, 0, 0);
    messages.push({ playerId: hitmanId, roundId, chatId: player.get(hitmanId)!.chatId, text: startText(player.get(targetId)!.name), targetRotation: 0, photoEntryId: player.get(targetId)!.entryId });
  }

  return {
    roundId,
    round: {
      mode,
      settings,
      state: 'In play',
      startedAt: now,
      anchorAt: now,
      anchorRotation: 0,
      currentRotation: 0,
      ring,
      ...(top.topRingSize > 0 && { topCount }),
    },
    participants,
    config: { currentRoundId: roundId, lastSettings: { [mode]: settings } },
    messages,
  };
}

// The Top ring settings of a Round: off (size 0) in Battle Royale and in a Deathmatch Round stored without them.
function topRingOf({ mode, settings }: Pick<Round, 'mode' | 'settings'>) {
  const s = mode === 'Deathmatch' ? (settings as DeathmatchSettings | undefined) : undefined;
  return { topRingSize: s?.topRingSize ?? 0, topRingSplitAt: s?.topRingSplitAt ?? 0 };
}

// Every Hitman's assignment, loop by loop, all recorded under rotation.
const assignments = (round: Pick<Round, 'ring' | 'topCount'>, rotation: number) => {
  const topCount = round.topCount ?? 0;
  return [round.ring.slice(0, topCount), round.ring.slice(topCount)].flatMap((loop) => newAssignments([], loop, rotation));
};

// The Rotation step, numbered due (missed Rotations collapse into this one step). Guard, re-checked in the transaction:
// the Round still ticks and its stored currentRotation is still below due, so overlapping drivers fire it once.
// underLine: the caller puts a line above each Target block (Resume), so the short block is used, as under a Zone line.
// now: when the step fires, for a Safe period that starts late; left out, the step is on time.
export function rotationStep(game: Game, due: number, rng: () => number, underLine = false, now?: number): Outcome {
  const round = game.round;
  if (!round || (round.state !== 'In play' && round.state !== 'Safe period') || round.currentRotation >= due) {
    return { refusal: `Rotation ${due} is not due.` };
  }
  const roundId = game.config!.currentRoundId!;
  const participants: Record<string, Partial<Participant>> = {};

  // 1. Waiting players join the ring.
  const joiners = Object.keys(game.participants).filter((id) => game.participants[id].state === 'waiting');
  for (const id of joiners) participants[id] = { state: 'alive' };
  let ring = [...round.ring, ...joiners]; // joiners go to the rest loop until the draw

  // 2. Battle Royale events due at this Rotation: the Final arena's start after the Safe period, the Safe period's start
  // (in place of the Zone events), or Zone closures and warnings.
  const phase = round.state === 'Safe period' ? startArena(game) : safePeriodStarts(round, due) ? startSafePeriod(game, due, now) : undefined;
  const zones = phase ? undefined : round.zones && zoneStep(round.zones, due, rotationMinutesOf(round));

  // 3. Only Playing holds Targets; in other phases the ring keeps its membership and nobody is sent a Target.
  const messages: Outbound[] = [];
  let topWrite: Partial<Round> = {}; // written whenever the Top ring is on, so a draw below the threshold clears the split
  const targetBlock = underLine || zones?.lines.length ? newTarget : newTargetAlone;
  if (round.state === 'In play' && !phase) {
    const previousTargets: Record<string, string> = {};
    for (const id of round.ring) {
      const target = targetOf(loopOf(round, id), id);
      if (target) previousTargets[id] = target;
    }
    const top = topRingOf(round);
    const drawn = drawRing(ring, (id) => game.participants[id]?.kills ?? 0, top, previousTargets, rng);
    ring = drawn.ring;
    if (top.topRingSize > 0) topWrite = { topCount: drawn.topCount };
    const player = new Map(game.roster.map((p) => [p.id, p]));
    for (const { hitmanId, targetId } of assignments(drawn, due)) {
      participants[targetId] = { ...participants[targetId], recentHitmen: updateRecentHitmen(game.participants[targetId].recentHitmen, hitmanId, due, due) };
      messages.push({ playerId: hitmanId, roundId, chatId: player.get(hitmanId)!.chatId, text: targetBlock(player.get(targetId)!.name), targetRotation: due, photoEntryId: player.get(targetId)!.entryId });
    }
  }

  return {
    roundId,
    round: { currentRotation: due, ring, ...topWrite, ...(zones && { zones: zones.zones }), ...phase?.round },
    participants,
    messages: phase?.messages ?? withZoneLines(messages, zones?.lines ?? [], game, roundId),
  };
}
