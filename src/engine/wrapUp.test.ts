import { expect, it } from 'vitest';
import { confirmResult, enterWrapUp, rankDeathmatch } from './wrapUp.ts';
import { rotationStep } from './round.ts';
import type { Game, Participant, Round } from './round.ts';
import { showMyCode } from './code.ts';
import { availableControls } from './controls.ts';
import { panelState } from './phase.ts';
import { wrapUp } from '../bot/messages.ts';

const NOW = Date.UTC(2026, 11, 8, 19, 0);
const roster = ['Ana L', 'Ben K', 'Cal W', 'Dee M', 'Eve P'].map((name, i) => ({ id: String(i + 1), name, chatId: 100 + i }));
const p = (kills: number, state: Participant['state'] = 'alive'): Participant => ({ state, kills, recentHitmen: [] });
const round = (over: Partial<Round> = {}) =>
  ({ mode: 'Deathmatch', state: 'In play', settings: { timeLimitMinutes: 45 }, startedAt: NOW, endsAt: NOW + 45 * 60_000, anchorAt: NOW, anchorRotation: 0, currentRotation: 3, ring: ['1', '2', '3', '4', '5'], ...over }) as Round;
const game = (over: Partial<Game> = {}): Game => ({
  config: { currentRoundId: 'r' },
  round: round(),
  participants: { '1': p(0), '2': p(0), '3': p(0), '4': p(0, 'dead'), '5': p(0) },
  roster,
  ...over,
});
// The Game after the outcome's writes are merged, as runCommand would leave it.
const apply = (g: Game, command: (g: Game) => ReturnType<typeof confirmResult>) => {
  const outcome = command(g);
  if ('refusal' in outcome) throw new Error(outcome.refusal);
  return { ...g, config: { ...g.config, ...outcome.config }, round: { ...g.round, ...outcome.round } as Round };
};

it('End Round now is accepted In play and Paused (clearing pausedAt), and messages everyone, the dead included', () => {
  const inPlay = enterWrapUp(game(), 'end Round now', NOW);
  expect(inPlay).toMatchObject({ roundId: 'r', round: { state: 'Wrap-up', wrapUpReason: 'end Round now' } });
  if ('refusal' in inPlay) return;
  expect(inPlay.messages.map((m) => [m.playerId, m.text])).toEqual(roster.map((r) => [r.id, wrapUp()]));
  expect(inPlay.messages.some((m) => m.targetRotation !== undefined)).toBe(false);

  const paused = enterWrapUp(game({ round: round({ state: 'Paused', pausedFrom: 'In play', pausedAt: NOW }) }), 'end Round now', NOW);
  expect(paused).toMatchObject({ round: { state: 'Wrap-up', wrapUpReason: 'end Round now', pausedAt: null } });
});

it('End Round now is refused in Wrap-up; a second press is refused as stale, showing the current state', () => {
  const after = apply(game(), (g) => enterWrapUp(g, 'end Round now', NOW));
  expect(enterWrapUp(after, 'end Round now', NOW)).toEqual({ refusal: 'Not offered: the Round is Wrap-up.' });
});

it('the time limit enters Wrap-up only at or after endsAt', () => {
  expect(enterWrapUp(game(), 'time limit', NOW + 45 * 60_000 - 1)).toHaveProperty('refusal');
  expect(enterWrapUp(game(), 'time limit', NOW + 45 * 60_000)).toMatchObject({ round: { state: 'Wrap-up', wrapUpReason: 'time limit' } });
});

it('ranks by Kills with ties sharing a position (1, 2, 2, 4); a removed player keeps their place', () => {
  const g = game({
    roster: roster.filter((r) => r.id !== '2'), // Ben K was removed: off the Roster, name still known
    names: { '2': 'Ben K' },
    participants: { '1': p(5), '2': p(5, 'removed'), '3': p(7), '4': p(4, 'dead'), '5': p(0) },
  });
  expect(rankDeathmatch(g).map((l) => [l.position, l.name, l.kills])).toEqual([
    [1, 'Cal W', 7],
    [2, 'Ana L', 5],
    [2, 'Ben K', 5],
    [4, 'Dee M', 4],
    [5, 'Eve P', 0],
  ]);
});

it('Confirm result fixes the ranking, ends the Round, clears currentRoundId and tells everyone the top 3 positions and their own count', () => {
  const g = game({
    round: round({ state: 'Wrap-up', wrapUpReason: 'time limit' }),
    participants: { '1': p(5), '2': p(5), '3': p(7), '4': p(4, 'dead'), '5': p(1) },
  });
  const outcome = confirmResult(g);
  if ('refusal' in outcome) throw new Error(outcome.refusal);
  expect(outcome.round).toEqual({ state: 'Ended', result: rankDeathmatch(g) });
  expect(outcome.config).toEqual({ currentRoundId: null, lastRoundId: 'r' });
  const text = (id: string) => outcome.messages.find((m) => m.playerId === id)!.text;
  expect(outcome.messages).toHaveLength(5);
  expect(text('1')).toBe("🏆 Round over. Here's how you fare against the other agents:\n1. Cal W, 7\n2. Ana L, 5\n2. Ben K, 5\nYour count: 5.");
  expect(text('5')).toBe("🏆 Round over. Here's how you fare against the other agents:\n1. Cal W, 7\n2. Ana L, 5\n2. Ben K, 5\nYour count: 1.");
  // A Roster player with no participant doc gets the result with 0.
  const late = confirmResult({ ...g, roster: [...roster, { id: '6', name: 'Fay R', chatId: 106 }] });
  if ('refusal' in late) throw new Error(late.refusal);
  expect(late.messages.find((m) => m.playerId === '6')!.text).toMatch(/Your count: 0\.$/);
});

it('a tie at third place makes more than three lines; players with no Kill are left out of the lines', () => {
  const g = game({ round: round({ state: 'Wrap-up', wrapUpReason: 'time limit' }), participants: { '1': p(5), '2': p(2), '3': p(7), '4': p(4), '5': p(4) } });
  const outcome = confirmResult(g);
  if ('refusal' in outcome) throw new Error(outcome.refusal);
  expect(outcome.messages[1].text).toBe("🏆 Round over. Here's how you fare against the other agents:\n1. Cal W, 7\n2. Ana L, 5\n3. Dee M, 4\n3. Eve P, 4\nYour count: 2.");
  const none = confirmResult({ ...g, participants: { '1': p(0), '2': p(0) } });
  if ('refusal' in none) throw new Error(none.refusal);
  expect(none.messages[0].text).toBe("🏆 Round over. Here's how you fare against the other agents:\nYour count: 0.");
});

it('a second Confirm result is refused as stale; every control is refused on an Ended Round', () => {
  const ended = apply(game({ round: round({ state: 'Wrap-up', wrapUpReason: 'end Round now' }) }), confirmResult);
  expect(ended.round!.state).toBe('Ended');
  expect(confirmResult(ended)).toEqual({ refusal: 'Not offered: the Round is No Round.' });
  expect(enterWrapUp(ended, 'end Round now', NOW)).toHaveProperty('refusal');
  expect(enterWrapUp(ended, 'time limit', NOW + 60 * 60_000)).toHaveProperty('refusal');
  expect(rotationStep(ended, 9, Math.random)).toHaveProperty('refusal');
  expect(showMyCode(ended, '1', 'A'.repeat(22), NOW, 'bot')).toHaveProperty('refusal');
  // The panel offers only Start, Broadcast and the Roster controls, none of which touch the Ended Round.
  expect(Object.keys(availableControls(panelState(ended.round!), 'Deathmatch', { arenaPending: false }))).toEqual([
    'Start Round',
    'Broadcast',
    'Edit name',
    'Ask again',
    'Remove',
  ]);
});
