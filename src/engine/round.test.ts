import { expect, it } from 'vitest';
import { startDeathmatch } from './round.ts';
import type { Game, Round } from './round.ts';
import { targetOf } from './ring.ts';
import { roundStartDeathmatch } from '../bot/messages.ts';

const roster = ['Ana L', 'Ben K', 'Cy D', 'Dee M', 'Eve P'].map((name, i) => ({ id: String(i + 1), name, chatId: 100 + i }));
const game = (over: Partial<Game> = {}): Game => ({ participants: {}, roster, ...over });
const NOW = Date.UTC(2026, 11, 8, 19, 0);

it('every Roster player becomes an alive participant with zero Kills in one ring, nobody their own Target; anchors and endsAt set', () => {
  const outcome = startDeathmatch(game({ participants: { '1': { state: 'dead', kills: 4, recentHitmen: [] } } }), { timeLimitMinutes: 45 }, NOW, Math.random);
  if ('refusal' in outcome) throw new Error(outcome.refusal);
  const ring = outcome.round!.ring!;
  expect([...ring].sort()).toEqual(['1', '2', '3', '4', '5']);
  for (const id of ring) expect(targetOf(ring, id)).not.toBe(id);
  for (const id of ring) expect(outcome.participants![id]).toEqual({ state: 'alive', kills: 0, recentHitmen: [{ hitmanId: ring[(ring.indexOf(id) + 4) % 5], rotation: 0 }] });
  expect(outcome.round).toMatchObject({
    mode: 'Deathmatch',
    settings: { timeLimitMinutes: 45 },
    state: 'In play',
    startedAt: NOW,
    endsAt: NOW + 45 * 60_000,
    anchorAt: NOW,
    anchorRotation: 0,
    currentRotation: 0,
  });
  expect(outcome.config).toEqual({ currentRoundId: outcome.roundId, lastSettings: { Deathmatch: { timeLimitMinutes: 45 } } });
});

it('sends every Roster player the Round start message with their own Target, recorded as Rotation 0', () => {
  const outcome = startDeathmatch(game(), { timeLimitMinutes: 45 }, NOW, Math.random);
  if ('refusal' in outcome) throw new Error(outcome.refusal);
  const ring = outcome.round!.ring!;
  const name = (id: string) => roster.find((p) => p.id === id)!.name;
  expect(outcome.messages.map((m) => m.playerId).sort()).toEqual(['1', '2', '3', '4', '5']);
  for (const m of outcome.messages) {
    expect(m).toEqual({
      playerId: m.playerId,
      roundId: outcome.roundId,
      chatId: roster.find((p) => p.id === m.playerId)!.chatId,
      text: roundStartDeathmatch(45, name(targetOf(ring, m.playerId)!)),
      targetRotation: 0,
    });
  }
});

it('the Round start message fills in the time limit and has the Target name only on the last line, after "Your Target:"', () => {
  const text = roundStartDeathmatch(30, 'Ben K');
  expect(text).toBe('🎯 Deathmatch is live. 30 minutes, most Kills wins. Expect a new Target every 5 minutes.\nYour Target: Ben K');
  const lines = text.split('\n');
  expect(lines[0]).not.toContain('Ben K');
  expect(lines.at(-1)).toBe('Your Target: Ben K');
});

it('is refused with fewer than two Roster players, saying why', () => {
  expect(startDeathmatch(game({ roster: roster.slice(0, 1) }), { timeLimitMinutes: 45 }, NOW, Math.random)).toEqual({
    refusal: 'Start needs at least two players on the Roster; it has 1.',
  });
  expect(startDeathmatch(game({ roster: [] }), { timeLimitMinutes: 45 }, NOW, Math.random)).toHaveProperty('refusal');
});

it('is refused while a Round is running, Wrap-up included, saying why; allowed once the last Round is Ended', () => {
  const round = { mode: 'Deathmatch', currentRotation: 3 } as Round;
  for (const state of ['In play', 'Paused', 'Wrap-up'] as const) {
    expect(startDeathmatch(game({ round: { ...round, state } as Round }), { timeLimitMinutes: 45 }, NOW, Math.random)).toEqual({
      refusal: `A Round is already running (${state}). Start is refused until its result is confirmed.`,
    });
  }
  expect(startDeathmatch(game({ round: { ...round, state: 'Ended' } }), { timeLimitMinutes: 45 }, NOW, Math.random)).not.toHaveProperty('refusal');
});

it('refuses a time limit that is not a whole number of minutes above zero', () => {
  for (const timeLimitMinutes of [0, -5, 2.5, NaN, '45' as unknown as number, undefined as unknown as number]) {
    expect(startDeathmatch(game(), { timeLimitMinutes }, NOW, Math.random)).toEqual({
      refusal: 'The time limit must be a whole number of minutes above zero.',
    });
  }
});
