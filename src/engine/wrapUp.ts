import { resultBattleRoyale, resultCalledEarly, resultDeathmatch, wrapUp } from '../bot/messages.ts';
import { isDeathmatchOver } from './clock.ts';
import { killsOf } from './death.ts';
import { isLiving } from './living.ts';
import { nextPhase, panelState } from './phase.ts';
import type { Game, Outcome, ResultLine } from './round.ts';

// Wrap-up by the Deathmatch time limit (the driver) or End Round now (a GM). Re-checked in the transaction,
// so overlapping drivers or a second GM's press enter Wrap-up once; the rest are refused with the current state.
export function enterWrapUp(game: Game, reason: 'time limit' | 'end Round now', now: number): Outcome {
  const round = game.round;
  const phase = round ? nextPhase(round, reason, { mode: round.mode, arenaPending: false }) : null;
  if (!round || !phase || (reason === 'time limit' && !isDeathmatchOver(round.endsAt, now))) {
    return { refusal: `Not offered: the Round is ${panelState(round ?? null)}.` };
  }
  const roundId = game.config!.currentRoundId!;
  return {
    roundId,
    round: round.state === 'Paused' ? { ...phase, pausedAt: null } : phase,
    messages: game.roster.map((p) => ({ playerId: p.id, roundId, chatId: p.chatId, text: wrapUp() })),
  };
}

// Every participant, removed ones included, and every credited puller Not in this Round, by recorded Kills;
// equal Kills are listed by name.
export function rankDeathmatch(game: Game): ResultLine[] {
  const name = (id: string) => game.roster.find((p) => p.id === id)?.name ?? game.names?.[id] ?? '';
  const pullers = Object.values(game.deaths ?? {}).flatMap((d) => (d.pullerId ? [d.pullerId] : []));
  const lines = [...new Set([...Object.keys(game.participants), ...pullers])]
    .map((playerId) => ({ playerId, name: name(playerId), kills: killsOf(game, playerId), position: 0 }))
    .sort((a, b) => b.kills - a.kills || a.name.localeCompare(b.name));
  lines.forEach((l, i) => (l.position = i > 0 && l.kills === lines[i - 1].kills ? lines[i - 1].position : i + 1));
  return lines;
}

// Confirm result in a Wrap-up or the Final arena: fixes the result, ends and locks the Round, announces it to everyone.
// Deathmatch: the ranking; the message lists the top 3 positions, leaving out players with no Kill (default, not in the spec).
// Battle Royale: the one living player after last alive or in the Final arena, no winner after End Round now.
export function confirmResult(game: Game): Outcome {
  const round = game.round;
  if (round?.state !== 'Wrap-up' && round?.state !== 'Final arena') return { refusal: `Not offered: the Round is ${panelState(round ?? null)}.` };
  const roundId = game.config!.currentRoundId!;
  const config = { currentRoundId: null, lastRoundId: roundId };
  const everyone = (text: string) => game.roster.map((p) => ({ playerId: p.id, roundId, chatId: p.chatId, text }));
  if (round.mode === 'Battle Royale') {
    // The phase, never a stored wrapUpReason, says the Final arena: a Revive that reopens play leaves the old reason stored.
    const byLiving = round.state === 'Final arena' || (round.state === 'Wrap-up' && round.wrapUpReason === 'last alive');
    const living = Object.keys(game.participants).filter((id) => isLiving(game.participants[id]));
    // User's answer (engine 5, admin 9): refused until exactly one is living; the GM revives or records arena deaths to get there.
    // With nobody living and nobody dead left to revive (all removed), the Round ends with no winner rather than blocking Start.
    if (byLiving && living.length > 1) return { refusal: `${living.length} players are living: record arena deaths until one is left.` };
    if (byLiving && !living.length && Object.values(game.participants).some((p) => p.state === 'dead')) {
      return { refusal: 'Nobody is living: Revive the last one standing before you confirm.' };
    }
    const winnerId = byLiving ? (living[0] ?? null) : null;
    const winner = winnerId ? resultBattleRoyale(game.roster.find((p) => p.id === winnerId)?.name ?? '') : resultCalledEarly();
    return { roundId, round: { state: 'Ended', result: { winnerId } }, config, messages: everyone(winner) };
  }
  const result = rankDeathmatch(game);
  const top = result.filter((l) => l.position <= 3 && l.kills > 0);
  return {
    roundId,
    round: { state: 'Ended', result },
    config,
    messages: game.roster.map((p) => ({
      playerId: p.id,
      roundId,
      chatId: p.chatId,
      text: resultDeathmatch(top, killsOf(game, p.id)),
    })),
  };
}
