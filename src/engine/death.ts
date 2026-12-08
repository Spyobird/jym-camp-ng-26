import type { Outbound } from '../bot/sendQueue.ts';
import { death, inheritedTarget } from '../bot/messages.ts';
import { removeFromRing, updateRecentHitmen } from './ring.ts';
import type { Death, Game, Outcome, Participant } from './round.ts';

export type DeathRecorded = Exclude<Outcome, { refusal: string }> & {
  kills?: number; // the puller's new Kill count
  hitmanId?: string; // the dead player's Hitman at the death, who inherits
  inheritedTargetId?: string;
};

// A player's Kills this Round: their participant's count, or for a puller Not in this Round (no participant doc,
// credited by HQ entry) the death records crediting them.
export const killsOf = (game: Pick<Game, 'participants' | 'deaths'>, id: string) =>
  game.participants[id]?.kills ?? Object.values(game.deaths ?? {}).filter((d) => d.pullerId === id).length;

// A player's latest death record, as [deathId, death].
export const currentDeath = (game: Game, playerId: string) =>
  Object.entries(game.deaths ?? {})
    .filter(([, d]) => d.playerId === playerId)
    .sort(([, a], [, b]) => a.recordedAt - b.recordedAt)
    .at(-1);

// The shared death-recording core (scan, HQ entry, arena). First write wins: an already dead player
// is refused with their current death. The ring is repaired as it stands now, whoever pulled and however long ago.
// The caller adds its own Kill message for the puller; a scanner who inherits gets it in that message instead.
export function recordDeath(
  game: Game,
  { playerId, pullerId, source, at }: { playerId: string; pullerId: string | null; source: Death['source']; at: number },
): { refusal: string; existing?: Death } | DeathRecorded {
  if (game.participants[playerId]?.state === 'dead') return { refusal: 'Already dead', existing: currentDeath(game, playerId)?.[1] };

  const round = game.round!;
  const roundId = game.config!.currentRoundId!;
  const rotation = round.currentRotation;
  const participants: Record<string, Partial<Participant>> = { [playerId]: { state: 'dead' } };
  const chat = (id: string) => game.roster.find((p) => p.id === id);
  const to = (id: string, text: string, targetRotation?: number): Outbound[] => {
    const player = chat(id);
    return player ? [{ playerId: id, roundId, chatId: player.chatId, text, ...(targetRotation === undefined ? {} : { targetRotation }) }] : [];
  };

  let kills: number | undefined;
  if (pullerId) {
    kills = killsOf(game, pullerId) + 1;
    if (game.participants[pullerId]) participants[pullerId] = { kills }; // a puller Not in this Round does not become a participant
  }

  const { ring, hitmanId, inheritedTargetId } = removeFromRing(round.ring, playerId);
  const messages = to(playerId, death(round.mode));
  if (hitmanId && inheritedTargetId) {
    const recentHitmen = updateRecentHitmen(game.participants[inheritedTargetId]?.recentHitmen ?? [], hitmanId, rotation, rotation);
    participants[inheritedTargetId] = { ...participants[inheritedTargetId], recentHitmen };
    const scannerInherits = source === 'scan' && hitmanId === pullerId;
    if (round.state === 'In play' && !scannerInherits) {
      messages.push(...to(hitmanId, inheritedTarget(chat(inheritedTargetId)?.name ?? ''), rotation));
    }
  }

  return {
    roundId,
    round: { ring },
    participants,
    deaths: { [`${playerId}-${at}`]: { playerId, pullerId, source, recordedAt: at, rotation } },
    messages,
    kills,
    hitmanId,
    inheritedTargetId,
  };
}
