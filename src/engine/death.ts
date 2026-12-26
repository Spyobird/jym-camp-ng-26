import type { Outbound } from '../bot/sendQueue.ts';
import { death, inheritedTarget } from '../bot/messages.ts';
import { loopOf, removeFromRing, updateRecentHitmen } from './ring.ts';
import type { Death, Game, Outcome, Participant, Round } from './round.ts';

export type DeathRecorded = Exclude<Outcome, { refusal: string }> & {
  kills?: number; // the puller's new Kill count
  hitmanId?: string; // the dead player's Hitman at the death, who inherits
  inheritedTargetId?: string;
};

// The death records crediting a player; their Kill count above this is Bonus Kills.
export const deathKillsOf = (game: Pick<Game, 'deaths'>, id: string) => Object.values(game.deaths ?? {}).filter((d) => d.pullerId === id).length;

// A player's Kills this Round: their participant's count, or for a puller Not in this Round (no participant doc,
// credited by HQ entry) the death records crediting them.
export const killsOf = (game: Pick<Game, 'participants' | 'deaths'>, id: string) => game.participants[id]?.kills ?? deathKillsOf(game, id);

// A player's latest death record, as [deathId, death].
export const currentDeath = (game: Game, playerId: string) =>
  Object.entries(game.deaths ?? {})
    .filter(([, d]) => d.playerId === playerId)
    .sort(([, a], [, b]) => a.recordedAt - b.recordedAt)
    .at(-1);

// The shared death-recording core (scan, HQ entry, arena). First write wins: an already dead player
// is refused with their current death. The ring is repaired as it stands now, whoever pulled and however long ago.
// The caller adds its own Kill message for the puller; a scanner who inherits gets their New Target from the caller too.
export function recordDeath(
  game: Game,
  { playerId, pullerId, source, at }: { playerId: string; pullerId: string | null; source: Death['source']; at: number },
): { refusal: string; existing?: Death } | DeathRecorded {
  if (game.participants[playerId]?.state === 'dead') return { refusal: 'Already dead', existing: currentDeath(game, playerId)?.[1] };

  const round = game.round!;
  const roundId = game.config!.currentRoundId!;
  const participants: Record<string, Partial<Participant>> = { [playerId]: { state: 'dead' } };

  let kills: number | undefined;
  if (pullerId) {
    kills = killsOf(game, pullerId) + 1;
    if (game.participants[pullerId]) participants[pullerId] = { kills }; // a puller Not in this Round does not become a participant
  }

  const { round: ringWrite, messages: inherited, ...repair } = repairRing(game, playerId, participants, source === 'scan' ? pullerId : null);
  const player = game.roster.find((p) => p.id === playerId);
  const messages: Outbound[] = player ? [{ playerId, roundId, chatId: player.chatId, text: death(round.mode) }] : [];

  return {
    roundId,
    round: ringWrite,
    participants,
    deaths: { [`${playerId}-${at}`]: { playerId, pullerId, source, recordedAt: at, rotation: round.currentRotation } },
    messages: [...messages, ...inherited],
    kills,
    ...repair,
  };
}

// The ring repair at a death or a Remove, within the player's loop: the player's Hitman inherits their Target, writing into
// participants; round is the ring write (topCount lowered when a Top ring player leaves). In play the
// Hitman is told (unless toldElsewhere: a scanner gets it as New Target after their Kill message) and owed it until delivered: their
// targetSentRotation already holds this Rotation, so it drops below it for resendTargets.
export function repairRing(game: Game, playerId: string, participants: Record<string, Partial<Participant>>, toldElsewhere: string | null = null) {
  const round = game.round!;
  const rotation = round.currentRotation;
  const { hitmanId, inheritedTargetId } = removeFromRing(loopOf(round, playerId), playerId);
  const write: Partial<Round> = { ring: round.ring.filter((id) => id !== playerId) };
  const i = round.ring.indexOf(playerId);
  if (i !== -1 && i < (round.topCount ?? 0)) write.topCount = round.topCount! - 1;
  const messages: Outbound[] = [];
  if (hitmanId && inheritedTargetId) {
    const recentHitmen = updateRecentHitmen(game.participants[inheritedTargetId]?.recentHitmen ?? [], hitmanId, rotation, rotation);
    participants[inheritedTargetId] = { ...participants[inheritedTargetId], recentHitmen };
    const hitman = game.roster.find((p) => p.id === hitmanId);
    if (round.state === 'In play') {
      participants[hitmanId] = { ...participants[hitmanId], targetSentRotation: rotation - 1 };
      const target = game.roster.find((p) => p.id === inheritedTargetId);
      if (hitman && hitmanId !== toldElsewhere) {
        const text = inheritedTarget(target?.name ?? '');
        messages.push({ playerId: hitmanId, roundId: game.config!.currentRoundId!, chatId: hitman.chatId, text, targetRotation: rotation, photoEntryId: target?.entryId });
      }
    }
  }
  return { round: write, hitmanId, inheritedTargetId, messages };
}
