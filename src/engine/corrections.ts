import type { Outbound } from '../bot/sendQueue.ts';
import { killGiven, killTakenAway, returnedFromJail, revived } from '../bot/messages.ts';
import { availableControls } from './controls.ts';
import type { Control } from './controls.ts';
import { currentDeath, killsOf } from './death.ts';
import { recentHitmenOf } from './hqEntry.ts';
import { panelState } from './phase.ts';
import type { Game, Outcome, Participant } from './round.ts';

// GM corrections to deaths (Change puller, Revive) and the Deathmatch respawn (Returned and its undo). None touches the ring.

const notOffered = (game: Game, control: Control): Outcome | undefined => {
  const round = game.round;
  const state = panelState(round ?? null);
  const offered = round && availableControls(state, round.mode, { arenaPending: false, returnedRotationFired: false })[control];
  return offered ? undefined : { refusal: `Not offered: the Round is ${state}.` };
};

const nameOf = (game: Game, id: string) => game.roster.find((p) => p.id === id)?.name ?? game.names?.[id] ?? '';

const to = (game: Game, id: string, text: string): Outbound[] => {
  const player = game.roster.find((p) => p.id === id);
  return player ? [{ playerId: id, roundId: game.config!.currentRoundId!, chatId: player.chatId, text }] : [];
};

const stateOf = (game: Game, id: string) => `${nameOf(game, id)} is ${game.participants[id]?.state ?? 'not in this Round'}`;

// Change puller: moves or removes a death's Kill (pullerId null: "no Kill"). Only the credit and both pullers' counts change;
// a puller Not in this Round has no participant, their count being the death records.
export function changePuller(game: Game, { deathId, pullerId }: { deathId: string; pullerId: string | null }): Outcome {
  const refused = notOffered(game, 'Change puller');
  if (refused) return refused;
  const death = game.deaths?.[deathId];
  if (!death) return { refusal: 'That death is no longer on the record.' };
  if (death.source === 'arena') return { refusal: 'An arena death carries no Kill.' };
  if (pullerId === death.pullerId) return { refusal: `Already ${pullerId ? `credited to ${nameOf(game, pullerId)}` : 'no Kill'}.` };
  if (pullerId === death.playerId) return { refusal: 'A player cannot pull their own sash.' };
  if (pullerId !== null && !game.roster.some((p) => p.id === pullerId) && !recentHitmenOf(game, death.playerId).some((e) => e.hitmanId === pullerId)) {
    return { refusal: 'That puller is not on the Roster.' };
  }

  const dead = nameOf(game, death.playerId);
  const participants: Record<string, Partial<Participant>> = {};
  const messages: Outbound[] = [];
  const credit = (id: string, by: number, text: (dead: string, kills: number) => string) => {
    const kills = killsOf(game, id) + by;
    if (game.participants[id]) participants[id] = { kills };
    messages.push(...to(game, id, text(dead, kills)));
  };
  if (death.pullerId) credit(death.pullerId, -1, killTakenAway);
  if (pullerId) credit(pullerId, 1, killGiven);
  return { roundId: game.config!.currentRoundId!, deaths: { [deathId]: { ...death, pullerId } }, participants, messages };
}

// Revive: strikes a dead player's current death and its Kill. They wait for the next Rotation; the ring stays as it is.
// The puller is not told (default, spec Open questions bot 13).
export function revive(game: Game, playerId: string): Outcome {
  const refused = notOffered(game, 'Revive');
  if (refused) return refused;
  const player = game.participants[playerId];
  if (player?.state !== 'dead') {
    const returned = player?.state === 'waiting' && player.returnedAt != null;
    return { refusal: returned ? 'Returned: Change puller to "no Kill" is the only fix left for that death.' : `Not dead: ${stateOf(game, playerId)}.` };
  }

  const [deathId, death] = currentDeath(game, playerId)!; // every dead player has a death record
  const participants: Record<string, Partial<Participant>> = { [playerId]: { state: 'waiting', returnedAt: null } };
  if (death.pullerId && game.participants[death.pullerId]) participants[death.pullerId] = { kills: killsOf(game, death.pullerId) - 1 };
  return { roundId: game.config!.currentRoundId!, deaths: { [deathId]: null }, participants, messages: to(game, playerId, revived()) };
}

// Returned (Deathmatch, In play or Paused): a dead player waits at HQ and joins the ring at the next Rotation.
export function markReturned(game: Game, playerId: string, now: number): Outcome {
  if (game.round?.mode === 'Battle Royale') return { refusal: 'Battle Royale has no Returned: an NPC stays dead unless revived.' };
  const refused = notOffered(game, 'Returned');
  if (refused) return refused;
  if (game.participants[playerId]?.state !== 'dead') return { refusal: `Not dead: ${stateOf(game, playerId)}.` };
  return {
    roundId: game.config!.currentRoundId!,
    participants: { [playerId]: { state: 'waiting', returnedAt: now } },
    messages: to(game, playerId, returnedFromJail()),
  };
}

// Undo Returned: back to dead, death record unchanged, until the Rotation that puts them in the ring fires.
// The player is not told (default, spec Open questions bot 13).
export function undoReturned(game: Game, playerId: string): Outcome {
  const refused = notOffered(game, 'Undo Returned');
  if (refused) return refused;
  const player = game.participants[playerId];
  if (player?.state !== 'waiting' || player.returnedAt == null) return { refusal: `Not Returned and waiting: ${stateOf(game, playerId)}.` };
  return { roundId: game.config!.currentRoundId!, participants: { [playerId]: { state: 'dead', returnedAt: null } }, messages: [] };
}
