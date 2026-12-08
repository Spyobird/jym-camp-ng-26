import { expect, it } from 'vitest';
import { boardView } from './board.ts';
import type { BoardInput } from './board.ts';
import type { Participant, Round } from './round.ts';

const MIN = 60_000;
const start = 1_000_000_000_000;
const round = {
  mode: 'Deathmatch',
  settings: { timeLimitMinutes: 45 },
  state: 'In play',
  startedAt: start,
  endsAt: start + 45 * MIN,
  anchorAt: start,
  anchorRotation: 0,
  currentRotation: 2,
  ring: ['a', 'b', 'c'],
} as Round;
const p = (kills: number, state: Participant['state'] = 'alive'): Participant => ({ state, kills, recentHitmen: [] });
const names = { a: 'Ana L', b: 'Ben K', c: 'Cal W', d: 'Dee M', e: 'Eli P' };
const participants = { a: p(3), b: p(5, 'dead'), c: p(5), d: p(0, 'waiting'), e: p(1, 'removed') };
const input = (r: Partial<Round>): BoardInput => ({ round: { ...round, ...r } as Round, participants, names });
const now = start + 12 * MIN;
const topKills = [
  { name: 'Ben K', kills: 5 },
  { name: 'Cal W', kills: 5 },
  { name: 'Ana L', kills: 3 },
  { name: 'Eli P', kills: 1 },
];

it('In play: counts down to the next Rotation and to the Round end, top Kills not final', () => {
  expect(boardView(input({}), now)).toEqual({
    mode: 'Deathmatch',
    zones: null,
    announcement: null,
    timerEndsAt: start + 15 * MIN,
    caption: 'until the next Rotation',
    roundEndsAt: start + 45 * MIN,
    roundTimeLeft: null,
    countAlive: null,
    topKills,
    final: false,
    serverTime: now,
  });
});

it('Paused: PAUSED, clock stopped, Round time left fixed at endsAt - pausedAt', () => {
  expect(boardView(input({ state: 'Paused', pausedFrom: 'In play', pausedAt: start + 20 * MIN }), now)).toMatchObject({
    announcement: 'PAUSED',
    timerEndsAt: null,
    caption: 'clock stopped',
    roundEndsAt: null,
    roundTimeLeft: 25 * MIN,
    topKills,
    final: false,
  });
});

it('Wrap-up: results soon, clock stopped, top Kills as recorded', () => {
  expect(boardView(input({ state: 'Wrap-up', wrapUpReason: 'time limit' }), now)).toMatchObject({
    announcement: 'Round over, results soon',
    timerEndsAt: null,
    caption: 'clock stopped',
    roundEndsAt: null,
    roundTimeLeft: null,
    topKills,
    final: false,
  });
});

it('Result confirmed (and between Rounds): names everyone sharing first place, top Kills final', () => {
  expect(boardView(input({ state: 'Ended' }), now)).toMatchObject({
    mode: 'Deathmatch',
    announcement: 'Round over. Most Kills: Ben K and Cal W, 5',
    timerEndsAt: null,
    caption: 'clock stopped',
    topKills,
    final: true,
  });
  expect(boardView({ ...input({ state: 'Ended' }), participants: { a: p(0) } }, now).announcement).toBe('Round over. No Kills.');
});

it('before the first Round: the holding screen, clock stopped, nobody listed', () => {
  expect(boardView({ participants: {}, names }, now)).toEqual({
    mode: null,
    zones: null,
    announcement: null,
    timerEndsAt: null,
    caption: 'clock stopped',
    roundEndsAt: null,
    roundTimeLeft: null,
    countAlive: null,
    topKills: [],
    final: false,
    serverTime: now,
  });
});

it('lists a puller credited at HQ while Not in this Round, by their death records', () => {
  const death = (playerId: string) => ({ playerId, pullerId: 'f', source: 'HQ' as const, recordedAt: 0, rotation: 1 });
  const view = boardView({ ...input({}), deaths: { x: death('a'), y: death('b') }, names: { ...names, f: 'Fay Q' } }, now);
  expect(view.topKills).toEqual([...topKills.slice(0, 3), { name: 'Fay Q', kills: 2 }, topKills[3]]);
});

it('top 8: ordered by Kills, ties by name, cut at 8', () => {
  const ids = 'abcdefghij'.split('');
  const many = Object.fromEntries(ids.map((id, i) => [id, p(10 - Math.floor(i / 2))]));
  const view = boardView({ round, participants: many, names: Object.fromEntries(ids.map((id) => [id, `Z${10 - ids.indexOf(id)}`])) }, now);
  expect(view.topKills).toEqual([
    { name: 'Z10', kills: 10 },
    { name: 'Z9', kills: 10 },
    { name: 'Z7', kills: 9 },
    { name: 'Z8', kills: 9 },
    { name: 'Z5', kills: 8 },
    { name: 'Z6', kills: 8 },
    { name: 'Z3', kills: 7 },
    { name: 'Z4', kills: 7 },
  ]);
});

it('carries no participant state, death, victim name or ring data', () => {
  for (const state of ['In play', 'Paused', 'Wrap-up', 'Ended'] as const) {
    const view = boardView(input({ state } as Partial<Round>), now);
    for (const k of view.topKills) expect(Object.keys(k).sort()).toEqual(['kills', 'name']);
    const json = JSON.stringify(view);
    for (const leak of ['alive', 'dead', 'waiting', 'removed', 'ring', 'recentHitmen', 'Dee M', '"a"', '"b"', '"c"']) expect(json).not.toContain(leak);
  }
});
