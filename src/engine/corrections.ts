import type { Outbound } from '../bot/sendQueue.ts';
import { bonusKillGiven, bonusKillTakenBack, killGiven, killTakenAway, returnedFromJail, revived } from '../bot/messages.ts';
import { tickMayFire } from './clock.ts';
import { notOffered } from './controls.ts';
import { currentDeath, deathKillsOf, killsOf } from './death.ts';
import { recentHitmenOf } from './hqEntry.ts';
import { afterWrites, livingCount } from './living.ts';
import type { Game, Outcome, Participant } from './round.ts';
import { safePeriodStarts } from './safePeriod.ts';

// GM corrections to deaths (Change puller, Revive), Bonus Kills and the Deathmatch respawn (Returned and its undo). None touches the ring.

const nameOf = (game: Game, id: string) => game.roster.find((p) => p.id === id)?.name ?? game.names?.[id] ?? '';

const to = (game: Game, id: string, text: string): Outbound[] => {
  const player = game.roster.find((p) => p.id === id);
  return player ? [{ playerId: id, roundId: game.config!.currentRoundId!, chatId: player.chatId, text }] : [];
};

const stateOf = (game: Game, id: string) => `${nameOf(game, id)} is ${game.participants[id]?.state ?? 'not in this Round'}`;

// Change puller: moves or removes a death's Kill (pullerId null: "no Kill"). Only the credit and both pullers' counts change;
// a puller Not in this Round has no participant, their count being the death records.
export function changePuller(game: Game, { deathId, pullerId }: { deathId: string; pullerId: string | null }): Outcome {
  const refusal = notOffered(game, 'Change puller');
  if (refusal) return { refusal };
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

// Bonus Kill: a GM adds amount (−10 to 10, not 0) to a player's Kill count, with no death and no ring change.
// A take-back stops at the death Kills, so it never removes a real Kill.
export function bonusKill(game: Game, playerId: string, amount: number): Outcome {
  const refusal = notOffered(game, 'Bonus Kill');
  if (refusal) return { refusal };
  const state = game.participants[playerId]?.state;
  if (!state || state === 'removed') return { refusal: `No Bonus Kill: ${stateOf(game, playerId)}.` };
  if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 10) return { refusal: 'A Bonus Kill is a whole number from −10 to 10, not 0.' };
  const before = killsOf(game, playerId);
  const bonus = before - deathKillsOf(game, playerId);
  if (-amount > bonus) return { refusal: `Only ${bonus} Bonus Kill${bonus === 1 ? '' : 's'} to take back.` };
  const kills = before + amount;
  const text = amount > 0 ? bonusKillGiven(amount, kills) : bonusKillTakenBack(-amount, kills);
  return { roundId: game.config!.currentRoundId!, participants: { [playerId]: { kills } }, messages: to(game, playerId, text) };
}

// Whether the next Rotation deals a Target to a player who is Waiting in participants: it fires in play before the time limit,
// or at once on Resume; it does not start the Safe period; and someone else is there to be the Target.
function nextRotationDeals(game: Game, participants: Record<string, Participant>) {
  const round = game.round!;
  const next = round.currentRotation + 1;
  const fires = round.state === 'Paused' ? round.pausedFrom === 'In play' : round.state === 'In play' && tickMayFire(round, next);
  return fires && !safePeriodStarts({ ...round, state: 'In play' }, next) && livingCount(participants) > 1;
}

// Revive: strikes a dead player's current death and its Kill. They wait for the next Rotation; the ring stays as it is.
// The puller is not told (default, spec Open questions bot 13).
// A Revive that reopens play promises no Target here: if one is dealt, it is in the Resume message sent right after.
export function revive(game: Game, playerId: string): Outcome {
  const refusal = notOffered(game, 'Revive');
  if (refusal) return { refusal };
  const player = game.participants[playerId];
  if (player?.state !== 'dead') {
    const returned = player?.state === 'waiting' && player.returnedAt != null;
    return { refusal: returned ? 'Returned: Change puller to "no Kill" is the only fix left for that death.' : `Not dead: ${stateOf(game, playerId)}.` };
  }

  const [deathId, death] = currentDeath(game, playerId)!; // every dead player has a death record
  const participants: Record<string, Partial<Participant>> = { [playerId]: { state: 'waiting', returnedAt: null } };
  if (death.pullerId && game.participants[death.pullerId]) participants[death.pullerId] = { kills: killsOf(game, death.pullerId) - 1 };
  return { roundId: game.config!.currentRoundId!, deaths: { [deathId]: null }, participants, messages: to(game, playerId, revived(nextRotationDeals(game, afterWrites(game, participants)))) };
}

// Returned (Deathmatch, In play or Paused): a dead player waits at HQ and joins the ring at the next Rotation.
export function markReturned(game: Game, playerId: string, now: number): Outcome {
  if (game.round?.mode === 'Battle Royale') return { refusal: 'Battle Royale has no Returned: an NPC stays dead unless revived.' };
  const refusal = notOffered(game, 'Returned');
  if (refusal) return { refusal };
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
  const refusal = notOffered(game, 'Undo Returned');
  if (refusal) return { refusal };
  const player = game.participants[playerId];
  if (player?.state !== 'waiting' || player.returnedAt == null) return { refusal: `Not Returned and waiting: ${stateOf(game, playerId)}.` };
  return { roundId: game.config!.currentRoundId!, participants: { [playerId]: { state: 'dead', returnedAt: null } }, messages: [] };
}
