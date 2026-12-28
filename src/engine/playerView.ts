import type { LiveState } from '../store/live.ts';
import type { PortalMessage } from '../store/portalMessages.ts';
import { boardView } from './board.ts';
import type { BoardView } from './board.ts';
import { killsOf } from './death.ts';
import { loopOf, targetOf } from './ring.ts';

// What a Portal player's page shows (Portal spec, Game screen): their own data and what the public TV board shows, never who
// hunts them. Times are epoch milliseconds.
export type PlayerView = Pick<BoardView, 'timerEndsAt' | 'caption' | 'roundEndsAt' | 'roundTimeLeft' | 'announcement' | 'serverTime'> & {
  name: string;
  status: string;
  target: { name: string; entryId: string | null; photoAt: number | null } | null;
  inPlay: boolean; // in play now: a null target means alone in their loop
  dead: boolean;
  kills: number | null; // this Round's; null between Rounds
  messages: PortalMessage[]; // newest first
};

// The first line that fits decides, so a dead player reads Down or NPC in every phase.
function statusOf({ round, participants }: LiveState, playerId: string): string {
  const state = participants[playerId]?.state;
  if (!round || round.state === 'Ended') return 'Waiting for the next Round';
  if (state === 'dead') return round.mode === 'Deathmatch' ? 'Down: report to HQ' : 'NPC';
  if (!state || state === 'removed') return 'In from the next Round';
  if (round.state === 'In play') return state === 'alive' ? 'In play' : 'In at the next Rotation';
  if (round.state === 'Final arena') return 'Every survivor is fair game';
  return `${round.state}: nobody is fair game`;
}

export function playerView(state: LiveState, playerId: string, now: number): PlayerView {
  const { round, participants, roster, names, namelist, portalMessages } = state;
  const { timerEndsAt, caption, roundEndsAt, roundTimeLeft, announcement, serverTime } = boardView(state, now);
  const running = !!round && round.state !== 'Ended';
  // The participant's state as well as the ring: they come from separate listeners, so a dead player can still be in the cached ring.
  const inPlay = round?.state === 'In play' && participants[playerId]?.state === 'alive';
  const targetId = inPlay ? targetOf(loopOf(round, playerId), playerId) : undefined;
  const target = roster.find((p) => p.id === targetId);
  return {
    name: names[playerId] ?? '',
    status: statusOf(state, playerId),
    timerEndsAt,
    caption,
    roundEndsAt,
    roundTimeLeft,
    announcement,
    serverTime,
    target: target ? { name: target.name, entryId: target.entryId ?? null, photoAt: (target.entryId && namelist[target.entryId]?.photoAt) || null } : null,
    inPlay,
    dead: running && participants[playerId]?.state === 'dead',
    kills: running ? killsOf(state, playerId) : null,
    messages: (portalMessages[playerId]?.messages ?? []).toReversed(),
  };
}
