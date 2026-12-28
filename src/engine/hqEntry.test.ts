import { expect, it } from 'vitest';
import { enterDeath, recentHitmenOf } from './hqEntry.ts';
import { rankDeathmatch } from './wrapUp.ts';
import type { Game, Participant, Round } from './round.ts';

const AT = Date.UTC(2026, 11, 8, 21, 42);
const alive = (kills = 0, over: Partial<Participant> = {}): Participant => ({ state: 'alive', kills, recentHitmen: [], ...over });
const round = (over: Partial<Round> = {}) => ({ mode: 'Deathmatch', state: 'In play', currentRotation: 5, ring: ['1', '2', '3', '4'], ...over }) as Round;
const game = (over: Partial<Game> = {}): Game => ({
  config: { currentRoundId: 'r1' },
  round: round(),
  participants: { '1': alive(2), '2': alive(), '3': alive(), '4': alive() },
  roster: ['Ana L', 'Ben K', 'Cal M', 'Dee M', 'Eve P'].map((name, i) => ({ id: String(i + 1), name, chatId: 101 + i })),
  ...over,
});
const DEATH = "💀 You're down, 47.\nReport back to HQ now. Hands off every sash until you're back.";
const texts = (o: ReturnType<typeof enterDeath>) => ('messages' in o ? o.messages ?? [] : []).map((m) => [m.playerId, m.text]);

it('lists the Hitmen of the current Rotation and the two before, with Rotations, including a mid-Rotation inheritance', () => {
  const recentHitmen = [
    { hitmanId: '4', rotation: 2 }, // older: not listed
    { hitmanId: '3', rotation: 3 },
    { hitmanId: '1', rotation: 4 },
    { hitmanId: '3', rotation: 5 },
    { hitmanId: '4', rotation: 5 }, // inherited Ben mid-Rotation 5
  ];
  expect(recentHitmenOf(game({ participants: { '2': alive(0, { recentHitmen }) } }), '2')).toEqual([
    { hitmanId: '3', rotation: 5 },
    { hitmanId: '4', rotation: 5 },
    { hitmanId: '1', rotation: 4 },
    { hitmanId: '3', rotation: 3 },
  ]);
});

it('refuses: already dead (with the record), Returned and waiting, waiting not Returned, Not in this Round, no Round', () => {
  const scanned = { playerId: '2', pullerId: '1', source: 'scan' as const, recordedAt: AT - 60_000, rotation: 5 };
  const dead = game({ participants: { ...game().participants, '2': alive(0, { state: 'dead' }) }, deaths: { d: scanned } });
  expect(enterDeath(dead, { playerId: '2', pullerId: '3', at: AT })).toEqual({ refusal: 'Already dead', existing: scanned });

  const waiting = (returnedAt?: number) => game({ participants: { ...game().participants, '5': alive(0, { state: 'waiting', returnedAt }) } });
  expect(enterDeath(waiting(AT), { playerId: '5', pullerId: null, at: AT })).toEqual({ refusal: 'Returned and waiting at HQ: not in the ring yet.' });
  expect(enterDeath(waiting(), { playerId: '5', pullerId: null, at: AT })).toEqual({ refusal: 'Waiting, not in the ring yet.' });
  expect(enterDeath(game(), { playerId: '5', pullerId: null, at: AT })).toEqual({ refusal: 'Not in this Round.' });
  expect(enterDeath(game({ round: undefined }), { playerId: '2', pullerId: null, at: AT })).toEqual({ refusal: 'Not offered: the Round is No Round.' });
  expect(enterDeath(game({ round: round({ state: 'Ended' }) }), { playerId: '2', pullerId: null, at: AT })).toEqual({ refusal: 'Not offered: the Round is No Round.' });
});

it('sends the Inherited Target In play only; the ring is repaired In play, Paused, Safe period and Wrap-up', () => {
  // Ring 1 -> 2 -> 3 -> 4. Ben (2) is entered dead, pulled by Dee (4); his Hitman Ana (1) inherits Cal (3).
  const phases = [round(), round({ state: 'Paused', pausedFrom: 'In play' }), round({ state: 'Safe period' }), round({ state: 'Wrap-up', wrapUpReason: 'time limit' })];
  for (const r of phases) {
    const outcome = enterDeath(game({ round: r }), { playerId: '2', pullerId: '4', at: AT });
    expect(outcome).toMatchObject({ round: { ring: ['1', '3', '4'] }, deaths: { [`2-${AT}`]: { pullerId: '4', source: 'HQ', recordedAt: AT, rotation: 5 } } });
    expect(outcome).not.toHaveProperty('kills');
    const inherited = ['1', '🎯 New Target. Your last one is already down.\nCal M'];
    expect(texts(outcome)).toEqual([['2', DEATH], ['4', "✅ The ICA has confirmed it: Ben K is down. That's 1. Keep going, 47."], ...(r.state === 'In play' ? [inherited] : [])]);
  }
});

it("each message goes to its own player's phone: the Kill to the puller's", () => {
  const outcome = enterDeath(game(), { playerId: '2', pullerId: '4', at: AT }) as { messages: { playerId: string; chatId: number }[] };
  expect(outcome.messages.map((m) => [m.playerId, m.chatId])).toEqual([['2', 102], ['4', 104], ['1', 101]]);
});

it('a puller who is also the current Hitman gets the Kill, then the Inherited Target; "no Kill" credits nobody', () => {
  expect(texts(enterDeath(game(), { playerId: '2', pullerId: '1', at: AT }))).toEqual([
    ['2', DEATH],
    ['1', "✅ The ICA has confirmed it: Ben K is down. That's 3. Keep going, 47."],
    ['1', '🎯 New Target. Your last one is already down.\nCal M'],
  ]);
  const noKill = enterDeath(game(), { playerId: '2', pullerId: null, at: AT });
  expect(noKill).toMatchObject({ participants: { '2': { state: 'dead' } }, deaths: { [`2-${AT}`]: { pullerId: null } } });
  expect(Object.values((noKill as { participants: Record<string, object> }).participants).some((p) => 'kills' in p)).toBe(false);
  expect(texts(noKill).map(([id]) => id)).toEqual(['2', '1']); // death message, Inherited Target; no Kill message
});

it('a puller Not in this Round is counted from the death records, without becoming a participant, and is ranked', () => {
  const earlier = { playerId: '3', pullerId: '5', source: 'HQ' as const, recordedAt: AT - 1000, rotation: 5 };
  const g = game({ deaths: { e: earlier } });
  const outcome = enterDeath(g, { playerId: '2', pullerId: '5', at: AT });
  expect(Object.keys((outcome as { participants: object }).participants)).not.toContain('5');
  expect(texts(outcome)).toContainEqual(['5', "✅ The ICA has confirmed it: Ben K is down. That's 2. Keep going, 47."]);
  const deaths = { ...g.deaths, ...(outcome as { deaths: Game['deaths'] }).deaths };
  expect(rankDeathmatch({ ...g, deaths }).find((l) => l.playerId === '5')).toMatchObject({ name: 'Eve P', kills: 2 });
});

it('refuses a puller who is neither on the Roster nor a recent Hitman', () => {
  expect(enterDeath(game(), { playerId: '2', pullerId: 'nobody', at: AT })).toEqual({ refusal: 'That puller is not on the Roster.' });
});

it('refuses the dead player as their own puller', () => {
  expect(enterDeath(game(), { playerId: '2', pullerId: '2', at: AT })).toEqual({ refusal: 'A player cannot pull their own sash.' });
});
