import { expect, it } from 'vitest';
import { newTargetAlone } from '../bot/messages.ts';
import { recordDeath } from './death.ts';
import type { DeathRecorded } from './death.ts';
import { resendTargets } from './resend.ts';
import type { Game, Participant, Round } from './round.ts';

const AT = Date.UTC(2026, 11, 8, 19, 10);
const alive = (kills = 0): Participant => ({ state: 'alive', kills, recentHitmen: [] });
const round = (over: Partial<Round> = {}) => ({ mode: 'Deathmatch', state: 'In play', currentRotation: 4, ring: ['1', '2', '3', '4'], ...over }) as Round;
const game = (over: Partial<Game> = {}): Game => ({
  config: { currentRoundId: 'r1' },
  round: round(),
  participants: { '1': alive(2), '2': alive(), '3': alive(), '4': alive() },
  roster: [
    { id: '1', name: 'Ana L', chatId: 101 },
    { id: '2', name: 'Ben K', chatId: 102 },
    { id: '3', name: 'Cal M', chatId: 103 },
    { id: '4', name: 'Dee M', chatId: 104 },
  ],
  ...over,
});
const DM_DEATH = "💀 You're down, 47.\nReport back to HQ now. Hands off every sash until you're back.";
const BR_DEATH = "💀 You're down, 47.\nReport back to HQ. You're an NPC for the rest of this Round: sash stays on, and you can't kill or be killed.";
const inherited = (name: string) => `🎯 New Target. Your last one is already down.\n${name}`;

it('credits the puller with the new count, records the death and repairs a ring of 3+: the Hitman inherits and is told', () => {
  // Ring 1 -> 2 -> 3 -> 4: Ben (2) dies at HQ, pulled by Ana (1); Ana is his Hitman and inherits Cal (3).
  const outcome = recordDeath(game(), { playerId: '2', pullerId: '1', source: 'HQ', at: AT });
  expect(outcome).toEqual({
    roundId: 'r1',
    round: { ring: ['1', '3', '4'] },
    participants: { '2': { state: 'dead' }, '1': { kills: 3, targetSentRotation: 3 }, '3': { recentHitmen: [{ hitmanId: '1', rotation: 4 }] } },
    deaths: { [`2-${AT}`]: { playerId: '2', pullerId: '1', source: 'HQ', recordedAt: AT, rotation: 4 } },
    messages: [
      { playerId: '2', roundId: 'r1', chatId: 102, text: DM_DEATH },
      { playerId: '1', roundId: 'r1', chatId: 101, text: inherited('Cal M'), targetRotation: 4 },
    ],
    kills: 3,
    hitmanId: '1',
    inheritedTargetId: '3',
  });
});

it('an inherited Target In play is owed to its Hitman until delivered: resendTargets picks them', () => {
  // Ana (1) already got Rotation 4's Target; Ben (2) dies, Ana inherits Cal (3), and that message is lost.
  const g = game({ participants: { ...game().participants, '1': { ...alive(2), targetSentRotation: 4 } } });
  const outcome = recordDeath(g, { playerId: '2', pullerId: null, source: 'HQ', at: AT }) as DeathRecorded;
  const after: Game = { ...g, round: { ...g.round!, ...outcome.round } as Round, participants: { ...g.participants, '1': { ...g.participants['1'], ...outcome.participants!['1'] } } };
  expect(resendTargets(after, () => false).map((m) => [m.playerId, m.text])).toContainEqual(['1', newTargetAlone('Cal M')]);
});

it('a no-Kill death credits nobody', () => {
  const outcome = recordDeath(game(), { playerId: '2', pullerId: null, source: 'HQ', at: AT });
  expect(outcome).toMatchObject({ participants: { '2': { state: 'dead' }, '3': {} }, deaths: { [`2-${AT}`]: { pullerId: null } }, kills: undefined });
  expect((outcome as { participants: object }).participants).toEqual({ '1': { targetSentRotation: 3 }, '2': { state: 'dead' }, '3': expect.anything() });
});

it('refuses an already dead player and returns their current death record', () => {
  const old = { playerId: '2', pullerId: '3', source: 'scan' as const, recordedAt: AT - 60_000, rotation: 1 };
  const current = { playerId: '2', pullerId: '1', source: 'scan' as const, recordedAt: AT - 1000, rotation: 4 };
  const g = game({ participants: { ...game().participants, '2': { ...alive(), state: 'dead' } }, deaths: { a: current, b: old } });
  expect(recordDeath(g, { playerId: '2', pullerId: '4', source: 'HQ', at: AT })).toEqual({ refusal: 'Already dead', existing: current });
});

it('a ring of two leaves the survivor with no Target; a ring of one leaves nobody to inherit', () => {
  const two = recordDeath(game({ round: round({ ring: ['1', '2'] }) }), { playerId: '2', pullerId: '1', source: 'HQ', at: AT });
  expect(two).toMatchObject({ round: { ring: ['1'] }, hitmanId: '1', inheritedTargetId: undefined });
  expect((two as { messages: unknown[] }).messages).toHaveLength(1); // the death message only
  const one = recordDeath(game({ round: round({ ring: ['2'] }) }), { playerId: '2', pullerId: null, source: 'HQ', at: AT });
  expect(one).toMatchObject({ round: { ring: [] }, hitmanId: undefined, inheritedTargetId: undefined });
  expect((one as { messages: unknown[] }).messages).toHaveLength(1);
});

it("the spec's worked case: Ana pulled Ben, the Rotation gave Ben Hitman Cal and Target Dee; Ana gets the Kill, Cal inherits Dee", () => {
  // After the Rotation: Cal (3) -> Ben (2) -> Dee (4) -> Ana (1) -> Cal.
  const outcome = recordDeath(game({ round: round({ ring: ['3', '2', '4', '1'] }) }), { playerId: '2', pullerId: '1', source: 'HQ', at: AT });
  expect(outcome).toMatchObject({
    round: { ring: ['3', '4', '1'] },
    participants: { '1': { kills: 3 }, '4': { recentHitmen: [{ hitmanId: '3', rotation: 4 }] } },
    hitmanId: '3',
    inheritedTargetId: '4',
  });
  expect((outcome as { messages: unknown[] }).messages).toContainEqual({ playerId: '3', roundId: 'r1', chatId: 103, text: inherited('Dee M'), targetRotation: 4 });
});

it('sends the Inherited Target only in a phase with Targets, and not to a scanner who inherits', () => {
  for (const r of [round({ state: 'Paused', pausedFrom: 'In play' }), round({ state: 'Wrap-up', wrapUpReason: 'time limit' })]) {
    const outcome = recordDeath(game({ round: r }), { playerId: '2', pullerId: '1', source: 'HQ', at: AT });
    expect(outcome).toMatchObject({ round: { ring: ['1', '3', '4'] }, messages: [{ text: DM_DEATH }] });
    expect((outcome as { messages: unknown[] }).messages).toHaveLength(1);
  }
  const scanned = recordDeath(game(), { playerId: '2', pullerId: '1', source: 'scan', at: AT });
  expect((scanned as { messages: unknown[] }).messages).toEqual([{ playerId: '2', roundId: 'r1', chatId: 102, text: DM_DEATH }]);
});

it('sends the death message for the mode', () => {
  const outcome = recordDeath(game({ round: round({ mode: 'Battle Royale' }) }), { playerId: '2', pullerId: null, source: 'arena', at: AT });
  expect((outcome as { messages: { text: string }[] }).messages[0].text).toBe(BR_DEATH);
});
