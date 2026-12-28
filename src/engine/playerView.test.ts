import { expect, it } from 'vitest';
import { newEntry } from '../store/namelist.ts';
import type { LiveState } from '../store/live.ts';
import { boardView } from './board.ts';
import { playerView } from './playerView.ts';
import type { Participant, Round } from './round.ts';

const MIN = 60_000;
const start = 1_000_000_000_000;
const now = start + 12 * MIN;
const names = { me: 'Wes P', b: 'Ben K', c: 'Cal W', d: 'Dee M' };
const round = {
  mode: 'Deathmatch',
  settings: { timeLimitMinutes: 45 },
  state: 'In play',
  startedAt: start,
  endsAt: start + 45 * MIN,
  anchorAt: start,
  anchorRotation: 0,
  currentRotation: 2,
  ring: ['me', 'b', 'c', 'd'],
} as Round;
const royale = { mode: 'Battle Royale', settings: { zones: [], arenaTriggerCount: 2, arenaName: 'Hall' }, endsAt: undefined } as Partial<Round>;
const paused = { state: 'Paused', pausedFrom: 'In play', pausedAt: now } as Partial<Round>;
const safe = { ...royale, state: 'Safe period' } as Partial<Round>;
const wrapUp = { state: 'Wrap-up', wrapUpReason: 'time limit' } as Partial<Round>;
const arena = { ...royale, state: 'Final arena' } as Partial<Round>;
const p = (state: Participant['state'] = 'alive', kills = 0): Participant => ({ state, kills, recentHitmen: [] });

// Everyone alive in one ring, me hunting Ben and hunted by Dee. mine: my participant's state, or null for none.
function live(over: Partial<Round> | null = {}, mine: Participant['state'] | null = 'alive'): LiveState {
  return {
    round: over ? ({ ...round, ...over } as Round) : undefined,
    participants: { ...(mine && { me: p(mine) }), b: p('alive', 4), c: p(), d: p('alive', 2) },
    roster: Object.entries(names).map(([id, name]) => ({ id, name, chatId: null, entryId: `e-${id}` })),
    names,
    players: {},
    deaths: {},
    namelist: { 'e-b': { ...newEntry('Ben K'), photoAt: 7 } },
    portalMessages: {},
  };
}
const ben = { name: 'Ben K', entryId: 'e-b', photoAt: 7 };

it.each<[string, Partial<Round> | null, Participant['state'] | null, string, boolean]>([
  ['no Round', null, null, 'Waiting for the next Round', false],
  ['Ended', { state: 'Ended' }, 'alive', 'Waiting for the next Round', false],
  ['Ended, dead', { state: 'Ended' }, 'dead', 'Waiting for the next Round', false],
  // still in the cached ring, which trails the participants
  ['dead, Deathmatch', {}, 'dead', 'Down: report to HQ', false],
  ['dead, Battle Royale', royale, 'dead', 'NPC', false],
  ['dead, Paused', paused, 'dead', 'Down: report to HQ', false],
  ['dead, Wrap-up', wrapUp, 'dead', 'Down: report to HQ', false],
  ['dead, Final arena', arena, 'dead', 'NPC', false],
  ['no participant', {}, null, 'In from the next Round', false],
  ['no participant, Paused', paused, null, 'In from the next Round', false],
  ['removed', {}, 'removed', 'In from the next Round', false],
  ['alive', {}, 'alive', 'In play', true],
  ['waiting', {}, 'waiting', 'In at the next Rotation', false],
  ['alive, Paused', paused, 'alive', 'Paused: nobody is fair game', false],
  ['alive, Safe period', safe, 'alive', 'Safe period: nobody is fair game', false],
  ['alive, Wrap-up', wrapUp, 'alive', 'Wrap-up: nobody is fair game', false],
  ['alive, Final arena', arena, 'alive', 'Every survivor is fair game', false],
  ['waiting, Paused', paused, 'waiting', 'Paused: nobody is fair game', false],
  ['waiting, Safe period', safe, 'waiting', 'Safe period: nobody is fair game', false],
  ['waiting, Wrap-up', wrapUp, 'waiting', 'Wrap-up: nobody is fair game', false],
  ['waiting, Final arena', arena, 'waiting', 'Every survivor is fair game', false],
])('%s', (_, over, mine, status, hasTarget) => {
  const view = playerView(live(over, mine), 'me', now);
  expect(view).toMatchObject({ name: 'Wes P', status, inPlay: hasTarget, dead: status === 'NPC' || status.startsWith('Down') });
  expect(view.target).toEqual(hasTarget ? ben : null);
});

it('alone in a loop: in play with no Target', () => {
  expect(playerView(live({ ring: ['me'] }), 'me', now)).toMatchObject({ status: 'In play', inPlay: true, target: null });
});

it('a Target with no photo has photoAt null', () => {
  expect(playerView(live(), 'b', now).target).toEqual({ name: 'Cal W', entryId: 'e-c', photoAt: null });
});

it('split Deathmatch: the last of the Top ring hunts the first of the Top ring', () => {
  expect(playerView(live({ ring: ['b', 'me', 'c', 'd'], topCount: 2 }), 'me', now).target).toEqual(ben);
});

it('never says who hunts the player, nor the Top Kills', () => {
  const view = playerView(live(), 'me', now);
  expect(view.target).toEqual(ben);
  const json = JSON.stringify(view);
  for (const leak of ['Dee M', 'e-d', '"d"', 'Cal W', 'topKills']) expect(json).not.toContain(leak);
});

it("the countdown and the announcement are the board's", () => {
  for (const over of [{}, paused, safe]) {
    const { timerEndsAt, caption, roundEndsAt, roundTimeLeft, announcement, serverTime } = boardView(live(over), now);
    expect(playerView(live(over), 'me', now)).toMatchObject({ timerEndsAt, caption, roundEndsAt, roundTimeLeft, announcement, serverTime });
  }
  expect(playerView(live(), 'me', now)).toMatchObject({ timerEndsAt: start + 15 * MIN, roundEndsAt: start + 45 * MIN });
});

it('Kills are the Round count, Bonus Kills included, and null between Rounds', () => {
  const state = live();
  state.participants.me = p('alive', 3); // one death record: the other two are Bonus Kills
  state.deaths = { x: { playerId: 'c', pullerId: 'me', source: 'scan', recordedAt: now, rotation: 2 } };
  expect(playerView(state, 'me', now).kills).toBe(3);
  expect(playerView({ ...state, round: { ...round, state: 'Ended' } as Round }, 'me', now).kills).toBeNull();
  expect(playerView(live(null), 'me', now).kills).toBeNull();
});

it("messages: the player's own, newest first", () => {
  const state = live();
  state.portalMessages = { me: { messages: [{ at: 1, text: 'old' }, { at: 2, text: 'new' }] }, b: { messages: [{ at: 3, text: 'for Ben' }] } };
  expect(playerView(state, 'me', now).messages).toEqual([{ at: 2, text: 'new' }, { at: 1, text: 'old' }]);
  expect(playerView(state, 'c', now).messages).toEqual([]);
});
