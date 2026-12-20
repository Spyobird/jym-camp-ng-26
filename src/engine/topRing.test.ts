import { expect, it } from 'vitest';
import { inheritedTarget, newTarget, newTargetAlone } from '../bot/messages.ts';
import { startBattleRoyale } from './battleRoyale.ts';
import { showMyCode } from './code.ts';
import { recordDeath } from './death.ts';
import type { DeathRecorded } from './death.ts';
import { resume } from './pause.ts';
import { resendTargets } from './resend.ts';
import { loopOf, targetOf } from './ring.ts';
import { removePlayer } from './roster.ts';
import { rotationStep, startDeathmatch } from './round.ts';
import type { Game, Outcome, Participant, Round } from './round.ts';

// The Top ring (ticket 49): in Deathmatch the players with the most Kills form their own loop, re-picked at every Rotation.
const NOW = Date.UTC(2026, 11, 18, 19, 0);
const players = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i + 1), name: `P${i + 1}`, chatId: 100 + i, entryId: `e${i + 1}` }));
const alive = (kills = 0): Participant => ({ state: 'alive', kills, recentHitmen: [] });
const settings = { timeLimitMinutes: 45, topRingSize: 3, topRingSplitAt: 5 };
// Top ring 1 -> 2 -> 3 -> 1; rest loop 4 -> 5 -> 6 -> 7 -> 4.
const round = (over: Partial<Round> = {}) =>
  ({ mode: 'Deathmatch', state: 'In play', settings, anchorAt: NOW, anchorRotation: 0, currentRotation: 4, endsAt: NOW + 45 * 60_000, ring: ['1', '2', '3', '4', '5', '6', '7'], topCount: 3, ...over }) as Round;
const game = (over: Partial<Game> = {}): Game => ({
  config: { currentRoundId: 'r1' },
  round: round(),
  participants: Object.fromEntries(['1', '2', '3', '4', '5', '6', '7'].map((id) => [id, alive()])),
  roster: players(7),
  ...over,
});
const ok = <T extends Outcome>(outcome: T | { refusal: string }) => {
  if ('refusal' in outcome) throw new Error(outcome.refusal);
  return outcome as Exclude<T, { refusal: string }>;
};
// Every ring player's Target, each in their own loop.
const targets = (r: Pick<Round, 'ring' | 'topCount'>) => Object.fromEntries(r.ring.map((id) => [id, targetOf(loopOf(r, id), id)]));

it('Round start with all-zero Kills and the Top ring on gives two loops, and every player a Target from their own loop', () => {
  const outcome = ok(startDeathmatch(game({ round: undefined, participants: {}, roster: players(25) }), { timeLimitMinutes: 45, topRingSize: 10, topRingSplitAt: 20 }, NOW, Math.random));
  const r = outcome.round as Round;
  expect(r.topCount).toBe(10);
  const top = new Set(r.ring.slice(0, 10));
  const t = targets(r);
  for (const id of r.ring) expect(top.has(t[id]!)).toBe(top.has(id));
  expect(outcome.messages.map((m) => m.playerId).sort()).toEqual(r.ring.toSorted());
  for (const m of outcome.messages) expect(m.text).toContain(`Your Target: P${t[m.playerId]}`);
});

it('a death in the Top ring gives the Hitman the next Target within the Top ring, and lowers topCount', () => {
  const outcome = recordDeath(game(), { playerId: '3', pullerId: '2', source: 'HQ', at: NOW }) as DeathRecorded;
  expect(outcome).toMatchObject({ round: { ring: ['1', '2', '4', '5', '6', '7'], topCount: 2 }, hitmanId: '2', inheritedTargetId: '1' });
  expect(outcome.messages).toContainEqual({ playerId: '2', roundId: 'r1', chatId: 101, text: inheritedTarget('P1'), targetRotation: 4, photoEntryId: 'e1' });
});

it('a death in the rest loop never hands over a Top ring player, and leaves topCount alone', () => {
  const outcome = recordDeath(game(), { playerId: '4', pullerId: '7', source: 'HQ', at: NOW }) as DeathRecorded;
  expect(outcome).toMatchObject({ round: { ring: ['1', '2', '3', '5', '6', '7'] }, hitmanId: '7', inheritedTargetId: '5' });
  expect(outcome.round).not.toHaveProperty('topCount');
});

it('a Remove repairs within the loop the same way; removing a player not in the ring leaves topCount alone', () => {
  const top = removePlayer(game(), '1', NOW);
  expect(top).toMatchObject({ round: { ring: ['2', '3', '4', '5', '6', '7'], topCount: 2 } });
  expect(ok(top).messages).toContainEqual(expect.objectContaining({ playerId: '3', text: inheritedTarget('P2') }));
  const rest = removePlayer(game(), '7', NOW);
  expect(rest).toMatchObject({ round: { ring: ['1', '2', '3', '4', '5', '6'] } });
  expect(ok(rest).round).not.toHaveProperty('topCount');
  expect(ok(rest).messages).toContainEqual(expect.objectContaining({ playerId: '6', text: inheritedTarget('P4') }));
  const waiting = game({ participants: { ...game().participants, '8': { ...alive(), state: 'waiting' } }, roster: players(8) });
  expect(ok(removePlayer(waiting, '8', NOW)).round).toBeUndefined();
});

it('a Top ring reduced to one player leaves them with no Target and no message; the next Rotation gives them one', () => {
  const g = game({ round: round({ ring: ['1', '2', '3', '4', '5', '6'], topCount: 2 }), participants: { ...game().participants, '1': alive(9) } });
  const death = recordDeath(g, { playerId: '2', pullerId: '1', source: 'HQ', at: NOW }) as DeathRecorded;
  expect(death.round).toEqual({ ring: ['1', '3', '4', '5', '6'], topCount: 1 });
  expect(death.messages.map((m) => m.playerId)).toEqual(['2']);
  const after: Game = { ...g, round: { ...g.round!, ...death.round } as Round, participants: { ...g.participants, '2': { ...alive(), state: 'dead' }, '1': alive(10) } };
  expect(targets(after.round!)['1']).toBeUndefined();
  expect(resendTargets(after, () => false).map((m) => m.playerId)).not.toContain('1');
  expect(ok(showMyCode(after, '1', 'T'.repeat(22), NOW, 'bot')).code!.hitman).toBe('');

  const step = ok(rotationStep(after, 5, Math.random));
  expect(step.round!.topCount).toBe(3);
  expect(step.round!.ring!.slice(0, 3)).toContain('1');
  expect(step.messages.find((m) => m.playerId === '1')!.text).toBe(newTargetAlone(`P${targets(step.round as Round)['1']}`));
});

it('a respawned player joins at the next Rotation in the loop their Kills earn', () => {
  const participants = { ...game().participants, '1': alive(1), '2': alive(1), '8': { ...alive(7), state: 'waiting' as const }, '9': { ...alive(0), state: 'waiting' as const } };
  const step = ok(rotationStep(game({ participants, roster: players(9) }), 5, Math.random));
  expect(step.round!.ring!.slice(0, 3).toSorted()).toEqual(['1', '2', '8']);
  expect(step.round!.ring!.slice(3)).toContain('9');
});

it('a Rotation below the threshold makes one loop and clears the split; nobody keeps their Target from their loop', () => {
  const g = game({ round: round({ ring: ['1', '2', '3', '4'], topCount: 2 }) });
  for (let i = 0; i < 50; i++) {
    const step = ok(rotationStep(g, 5, Math.random));
    expect(step.round!.topCount).toBe(0);
    const t = targets(step.round as Round);
    const before = targets(g.round!);
    for (const id of ['1', '2', '3', '4']) expect(t[id]).not.toBe(before[id]);
  }
});

it('showMyCode records the Hitman from the player\'s own loop, and resendTargets sends the Target from it', () => {
  expect(ok(showMyCode(game(), '1', 'T'.repeat(22), NOW, 'bot')).code!.hitman).toBe('3');
  expect(ok(showMyCode(game(), '4', 'T'.repeat(22), NOW, 'bot')).code!.hitman).toBe('7');
  expect(resendTargets(game(), () => false).map((m) => [m.playerId, m.text])).toEqual([
    ['1', newTargetAlone('P2')],
    ['2', newTargetAlone('P3')],
    ['3', newTargetAlone('P1')],
    ['4', newTargetAlone('P5')],
    ['5', newTargetAlone('P6')],
    ['6', newTargetAlone('P7')],
    ['7', newTargetAlone('P4')],
  ]);
});

it('Resume re-picks the Top ring by the Kills at that moment', () => {
  const participants = { ...game().participants, '5': alive(4), '6': alive(3), '7': alive(2) };
  const paused = game({ round: round({ state: 'Paused', pausedFrom: 'In play', pausedAt: NOW + 60_000 } as Partial<Round>), participants });
  const outcome = ok(resume(paused, NOW + 120_000, Math.random));
  expect(outcome.round!.topCount).toBe(3);
  expect(outcome.round!.ring!.slice(0, 3).toSorted()).toEqual(['5', '6', '7']);
});

it('Start refuses size 1, a fraction, a negative, and a threshold below size + 2; size 0 with any threshold starts with one loop', () => {
  const g = game({ round: undefined, participants: {}, roster: players(25) });
  const start = (top: object) => startDeathmatch(g, { timeLimitMinutes: 45, ...top }, NOW, Math.random);
  for (const topRingSize of [1, 2.5, -2]) {
    expect(start({ topRingSize, topRingSplitAt: 20 })).toEqual({ refusal: 'The Top ring size must be 0 (off) or a whole number of 2 or more.' });
  }
  for (const topRingSplitAt of [11, 0, 12.5, undefined]) {
    expect(start({ topRingSize: 10, topRingSplitAt })).toEqual({ refusal: 'The split threshold must be a whole number of at least 12, the Top ring size plus 2.' });
  }
  expect(start({ topRingSize: 10, topRingSplitAt: 12 })).not.toHaveProperty('refusal');
  for (const topRingSplitAt of [0, 3, 100]) {
    const outcome = ok(start({ topRingSize: 0, topRingSplitAt }));
    expect(outcome.round).not.toHaveProperty('topCount');
    expect(outcome.config!.lastSettings).toEqual({ Deathmatch: { timeLimitMinutes: 45, rotationMinutes: 5, topRingSize: 0, topRingSplitAt } });
  }
});

it('a Battle Royale Round has one ring and no topCount', () => {
  const br = { zones: [{ name: 'Field', closesOnRotation: 3 }], arenaTriggerCount: 2, arenaName: 'Hall' };
  const outcome = ok(startBattleRoyale(game({ round: undefined, participants: {}, roster: players(25) }), br, NOW, Math.random));
  expect(outcome.round).not.toHaveProperty('topCount');
  const step = ok(rotationStep(game({ round: { ...(outcome.round as Round), state: 'In play' }, participants: outcome.participants as Game['participants'], roster: players(25) }), 1, Math.random));
  expect(step.round).not.toHaveProperty('topCount');
});
