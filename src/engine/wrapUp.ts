import { resultDeathmatch, wrapUp } from '../bot/messages.ts';
import { isDeathmatchOver } from './clock.ts';
import { killsOf } from './death.ts';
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

// Confirm result in a Deathmatch Wrap-up: fixes the ranking, ends and locks the Round, announces it to everyone.
// The message lists the top 3 positions, leaving out players with no Kill (default, not in the spec).
export function confirmResult(game: Game): Outcome {
  const round = game.round;
  if (round?.state !== 'Wrap-up') return { refusal: `Not offered: the Round is ${panelState(round ?? null)}.` };
  const roundId = game.config!.currentRoundId!;
  const result = rankDeathmatch(game);
  const top = result.filter((l) => l.position <= 3 && l.kills > 0);
  return {
    roundId,
    round: { state: 'Ended', result },
    config: { currentRoundId: null, lastRoundId: roundId },
    messages: game.roster.map((p) => ({
      playerId: p.id,
      roundId,
      chatId: p.chatId,
      text: resultDeathmatch(top, killsOf(game, p.id)),
    })),
  };
}
