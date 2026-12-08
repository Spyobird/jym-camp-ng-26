import { finalArena } from '../bot/messages.ts';
import { notOffered } from './controls.ts';
import { recordDeath } from './death.ts';
import { isLiving } from './living.ts';
import { toEach } from './round.ts';
import type { BattleRoyaleSettings, Death, Game, Outcome } from './round.ts';

// The Final arena's start, at the Rotation step after the Safe period: the phase stops the ring and the clock (no later tick
// fires), and everyone on the Roster, NPCs included, gets the one Final arena message.
export function startArena(game: Game) {
  const roundId = game.config!.currentRoundId!;
  const text = finalArena((game.round!.settings as BattleRoyaleSettings).arenaName);
  return { round: { state: 'Final arena' as const }, messages: toEach(game.roster, roundId, text) };
}

// Arena death (Final arena, no confirm tap): a GM taps a living player down. Source arena, no puller, no Kill; the player is an
// NPC and gets the Battle Royale death message. First write wins: a second tap is refused with the existing record.
// The living count reaching one does not end play here; Confirm result does.
export function arenaDeath(game: Game, playerId: string, at: number): Outcome | { refusal: string; existing?: Death } {
  const refusal = notOffered(game, 'Arena death');
  if (refusal) return { refusal };
  const player = game.participants[playerId];
  if (player?.state !== 'dead' && !(player && isLiving(player))) return { refusal: 'Not in this Round.' };
  const recorded = recordDeath(game, { playerId, pullerId: null, source: 'arena', at });
  if ('refusal' in recorded) return recorded;
  const { kills: _k, hitmanId: _h, inheritedTargetId: _t, ...outcome } = recorded;
  return outcome;
}
