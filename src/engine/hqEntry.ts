import { killAtHq } from '../bot/messages.ts';
import { availableControls } from './controls.ts';
import { recordDeath } from './death.ts';
import { stopAtLastAlive } from './living.ts';
import { panelState } from './phase.ts';
import type { Death, Game, Outcome } from './round.ts';

// "Who pulled them?": the player's Hitmen of the current Rotation and the two before (inheritances included), newest first.
export function recentHitmenOf(game: Game, playerId: string) {
  const current = game.round?.currentRotation ?? 0;
  return (game.participants[playerId]?.recentHitmen ?? []).filter((e) => e.rotation >= current - 2).sort((a, b) => b.rotation - a.rotation);
}

// HQ entry: a GM records a death a scan could not, crediting pullerId (null: no Kill). The pick is not checked against
// past Targets; the puller may be dead or Not in this Round. First write wins refuses a second entry with the existing record.
export function enterDeath(
  game: Game,
  { playerId, pullerId, at }: { playerId: string; pullerId: string | null; at: number },
): Outcome | { refusal: string; existing?: Death } {
  const round = game.round;
  const state = panelState(round ?? null);
  if (!round || !availableControls(state, round.mode, { arenaPending: false, returnedRotationFired: false })['HQ entry']) {
    return { refusal: `Not offered: the Round is ${state}.` };
  }
  const player = game.participants[playerId];
  // Default, not in the spec (Open questions, engine 9): a waiting player who is not Returned is refused like Returned.
  if (player?.state === 'waiting') return { refusal: player.returnedAt ? 'Returned and waiting at HQ: not in the ring yet.' : 'Waiting, not in the ring yet.' };
  if (player?.state !== 'dead' && !round.ring.includes(playerId)) return { refusal: 'Not in this Round.' };
  if (pullerId === playerId) return { refusal: 'A player cannot pull their own sash.' };
  if (pullerId !== null && !game.roster.some((p) => p.id === pullerId) && !recentHitmenOf(game, playerId).some((e) => e.hitmanId === pullerId)) {
    return { refusal: 'That puller is not on the Roster.' };
  }

  const recorded = recordDeath(game, { playerId, pullerId, source: 'HQ', at });
  if ('refusal' in recorded) return recorded;
  const { kills, hitmanId: _h, inheritedTargetId: _t, messages, ...outcome } = recorded;
  const puller = game.roster.find((p) => p.id === pullerId);
  const dead = game.roster.find((p) => p.id === playerId)?.name ?? game.names?.[playerId] ?? '';
  const kill = puller && kills ? [{ playerId: puller.id, roundId: outcome.roundId, chatId: puller.chatId, text: killAtHq(dead, kills) }] : [];
  // Default, not in the spec (Open questions, bot 12): a puller who is also the current Hitman reads the Kill before the Inherited Target.
  return stopAtLastAlive(game, { ...outcome, messages: [...messages.filter((m) => m.playerId === playerId), ...kill, ...messages.filter((m) => m.playerId !== playerId)] }, at);
}
