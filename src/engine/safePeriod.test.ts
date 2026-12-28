import { expect, it } from 'vitest';
import { backOn, paused, safePeriod, wrapUp } from '../bot/messages.ts';
import { reviveAndReopen } from './battleRoyale.ts';
import { boardView } from './board.ts';
import { ROTATION_MS, countdownEnd, dueTick } from './clock.ts';
import { enterDeath } from './hqEntry.ts';
import { pause, resume } from './pause.ts';
import { rotationStep } from './round.ts';
import type { BattleRoyaleSettings, Game, Outcome, Participant, Round, ZoneState } from './round.ts';
import { removePlayer } from './roster.ts';
import { startFinalArena, undoStartFinalArena } from './safePeriod.ts';
import { holdZone } from './zones.ts';
import { driverPass } from '../driver.ts';
import type { Rounds } from '../store/rounds.ts';

const NOW = Date.UTC(2026, 11, 8, 20, 0);
const roster = ['Ana L', 'Ben K', 'Cal W', 'Dee M', 'Eve P'].map((name, i) => ({ id: String(i + 1), name, chatId: 101 + i }));
const p = (state: Participant['state'], kills = 0): Participant => ({ state, kills, recentHitmen: [] });
const zone = (name: string, closesOnRotation: number, over: Partial<ZoneState> = {}): ZoneState => ({ name, closesOnRotation, warned: null, closed: null, ...over });
const settings: BattleRoyaleSettings = { zones: [], arenaTriggerCount: 2, arenaName: 'Basketball Court' };
// Ana, Ben and Cal In ring (living count 3, trigger at 2); Dee an NPC; Eve Not in this Round. Field closed, Hall closes at 5.
const game = (over: Partial<Round> = {}, participants: Record<string, Participant> = {}): Game => ({
  config: { currentRoundId: 'r1' },
  round: {
    mode: 'Battle Royale', settings, state: 'In play', startedAt: NOW, anchorAt: NOW, anchorRotation: 0, currentRotation: 3, ring: ['1', '2', '3'],
    zones: [zone('Field', 3, { warned: 2, closed: 3 }), zone('Hall', 5), zone('Courtyard', 5)],
    ...over,
  } as Round,
  participants: { '1': p('alive', 1), '2': p('alive'), '3': p('alive'), '4': p('dead'), ...participants },
  roster,
  deaths: { d4: { playerId: '4', pullerId: '1', source: 'HQ', recordedAt: NOW, rotation: 1 } },
});
const ok = (o: Outcome) => {
  if ('refusal' in o) throw new Error(o.refusal);
  return o;
};
function apply(g: Game, o: Outcome): Game {
  const participants = { ...g.participants };
  for (const [id, w] of Object.entries(ok(o).participants ?? {})) participants[id] = { ...participants[id], ...w };
  const deaths = Object.fromEntries(Object.entries({ ...g.deaths, ...ok(o).deaths }).filter(([, d]) => d)) as Game['deaths'];
  return { ...g, round: { ...g.round!, ...ok(o).round } as Round, participants, deaths, roster: g.roster.filter((r) => ok(o).players?.[r.id]?.onRoster !== false) };
}
const texts = (o: Outcome) => ok(o).messages.map((m) => [m.playerId, m.text]);
const everyone = (text: string, ids = ['1', '2', '3', '4', '5']) => ids.map((id) => [id, text]);
const SAFE = safePeriod('Basketball Court', 5);

it('the Safe period message, verbatim', () => {
  expect(SAFE).toBe('⚠️ Ceasefire. No Kills for 5 minutes. Every Zone is closed. Get to the Basketball Court: the Final arena is next.');
});

it('the count trigger: a death or Remove bringing the living count to the trigger number sets it at once; the Safe period starts at the next tick', () => {
  const death = enterDeath(game(), { playerId: '3', pullerId: '1', at: NOW + 60_000 });
  const removed = removePlayer(game(), '3', NOW + 60_000);
  for (const o of [death, removed]) {
    const g = apply(game(), o);
    expect(g.round).toMatchObject({ state: 'In play', arenaRequestedAt: NOW + 60_000 });
    const tick = rotationStep(g, 4, Math.random);
    expect(apply(g, tick).round).toMatchObject({ state: 'Safe period', arenaRequestedAt: null, currentRotation: 4, scoreboardFrozen: true });
  }
  // Above the trigger number nothing is set; a Remove that lowers nothing (an NPC) sets nothing either.
  expect(apply(game({}, { '6': p('alive') }), enterDeath(game({}, { '6': p('alive') }), { playerId: '3', pullerId: null, at: NOW })).round!.arenaRequestedAt).toBeUndefined();
  expect(apply(game({}, { '3': p('dead') }), removePlayer(game({}, { '3': p('dead') }), '4', NOW)).round!.arenaRequestedAt).toBeUndefined();
  // A death while Paused from play sets it too; Resume's fresh Rotation then starts the Safe period.
  let g = apply(game(), pause(game(), NOW));
  g = apply(g, enterDeath(g, { playerId: '3', pullerId: null, at: NOW + 60_000 }));
  expect(g.round!.arenaRequestedAt).toBe(NOW + 60_000);
  expect(apply(g, resume(g, NOW + 120_000, Math.random)).round).toMatchObject({ state: 'Safe period', currentRotation: 4 });
});

it('Start Final arena sets the trigger; undo clears it; undo while the count condition holds leaves it set', () => {
  const g = apply(game(), startFinalArena(game(), NOW));
  expect(g.round!.arenaRequestedAt).toBe(NOW);
  expect(startFinalArena(g, NOW)).toEqual({ refusal: 'The Final arena is already on: the Safe period starts at the next Rotation.' });
  expect(apply(g, undoStartFinalArena(g)).round!.arenaRequestedAt).toBeNull();
  expect(undoStartFinalArena(game())).toEqual({ refusal: 'Not offered: the Round is In play.' }); // nothing pending
  expect(startFinalArena(game({ state: 'Safe period' }), NOW)).toEqual({ refusal: 'Not offered: the Round is Safe period.' });

  const atTrigger = apply(g, enterDeath(g, { playerId: '3', pullerId: null, at: NOW }));
  expect(undoStartFinalArena(atTrigger)).toEqual({ refusal: 'The living count is at the trigger number: the Final arena stays on.' });
});

it('a Revive that lifts the living count above the trigger number leaves the pending trigger set', () => {
  let g = apply(game(), enterDeath(game(), { playerId: '3', pullerId: '1', at: NOW }));
  g = apply(g, reviveAndReopen(g, '3', NOW, Math.random));
  expect(g.participants['3'].state).toBe('waiting');
  expect(g.round!.arenaRequestedAt).toBe(NOW);
  expect(apply(g, rotationStep(g, 4, Math.random)).round!.state).toBe('Safe period');
});

it('the schedule trigger (engine 3 reading): the last Zone\'s closing tick starts the Safe period itself; Hold delays it', () => {
  const g = game({ currentRotation: 4 });
  const tick = rotationStep(g, 5, Math.random);
  expect(apply(g, tick).round).toMatchObject({ state: 'Safe period', currentRotation: 5 });
  expect(texts(tick)).toEqual(everyone(SAFE)); // the last closure is folded into the Safe period message
  expect(apply(g, rotationStep(game({ currentRotation: 3 }), 4, Math.random)).round!.state).toBe('In play');
  const held = apply(g, holdZone(g));
  expect(apply(held, rotationStep(held, 5, Math.random)).round!.state).toBe('In play');
});

it('the Safe period tick closes every open Zone with no Zone lines, tells everyone including NPCs once, and sends no Target', () => {
  const g = apply(game({}, { '5': p('waiting') }), startFinalArena(game({}, { '5': p('waiting') }), NOW));
  const tick = rotationStep(g, 4, Math.random);
  const after = apply(g, tick);
  expect(after.round!.zones).toEqual([zone('Field', 3, { warned: 2, closed: 3 }), zone('Hall', 5, { closed: 4 }), zone('Courtyard', 5, { closed: 4 })]);
  expect(texts(tick)).toEqual(everyone(SAFE));
  expect(ok(tick).messages.some((m) => m.targetRotation !== undefined)).toBe(false);
  expect(after.round!.ring).toEqual(['1', '2', '3', '5']); // Waiting players still join, no reshuffle
  expect(after.participants['5'].state).toBe('alive');
});

it('with the trigger pending, the living count reaching one enters Wrap-up and no Safe period starts', () => {
  const g = apply(game({ arenaRequestedAt: NOW }, { '3': p('dead') }), enterDeath(game({ arenaRequestedAt: NOW }, { '3': p('dead') }), { playerId: '2', pullerId: '1', at: NOW }));
  expect(g.round).toMatchObject({ state: 'Wrap-up', wrapUpReason: 'last alive' });
  expect(rotationStep(g, 4, Math.random)).toEqual({ refusal: 'Rotation 4 is not due.' });
});

it('the living count reaching one during the Safe period enters Wrap-up', () => {
  const g = game({ state: 'Safe period', scoreboardFrozen: true }, { '3': p('dead') });
  const o = removePlayer(g, '2', NOW);
  expect(apply(g, o).round).toMatchObject({ state: 'Wrap-up', wrapUpReason: 'last alive' });
  expect(texts(o).filter(([, t]) => t === wrapUp())).toEqual(everyone(wrapUp(), ['1', '3', '4', '5']));
});

it('Pause in the Safe period, Resume at R: anchorAt R, anchorRotation n, no reshuffle, the Resume line above the Safe period message; the next tick is n + 1 at R + 5 min', () => {
  let g = game({ state: 'Safe period', currentRotation: 4, anchorRotation: 0 });
  const paused_ = pause(g, NOW + 21 * 60_000);
  expect(texts(paused_)).toEqual(everyone(paused()));
  g = apply(g, paused_);
  expect(g.round).toMatchObject({ state: 'Paused', pausedFrom: 'Safe period' });
  const R = NOW + 40 * 60_000;
  const resumed = resume(g, R, Math.random);
  expect(texts(resumed)).toEqual(everyone(`${backOn()}\n${SAFE}`));
  g = apply(g, resumed);
  expect(g.round).toMatchObject({ state: 'Safe period', anchorAt: R, anchorRotation: 4, currentRotation: 4, pausedAt: null, ring: ['1', '2', '3'] });
  expect(dueTick(g.round!, R + ROTATION_MS - 1)).toBeNull();
  expect(dueTick(g.round!, R + ROTATION_MS)).toBe(5);
});

it('a collapsed tick with the trigger pending starts the Safe period', () => {
  const g = game({ arenaRequestedAt: NOW });
  const tick = rotationStep(g, 8, Math.random);
  expect(apply(g, tick).round).toMatchObject({ state: 'Safe period', currentRotation: 8 });
  expect(texts(tick)).toEqual(everyone(SAFE));
});

it('a Safe period that starts late, after an outage, still lasts one full Rotation; the Final arena follows it', async () => {
  let g = game({ arenaRequestedAt: NOW });
  const rounds: Rounds = {
    current: async () => g,
    runCommand: async (command) => {
      const o = command(g);
      if (!('refusal' in o)) g = apply(g, o);
      return o;
    },
  };
  const pass = (now: number) => driverPass(() => g.round, rounds, now, Math.random);
  const back = NOW + 8 * ROTATION_MS + 4 * 60_000; // four minutes into Rotation 8
  await pass(back);
  expect(g.round).toMatchObject({ state: 'Safe period', currentRotation: 8 });
  expect(countdownEnd(g.round!)).toBe(back + ROTATION_MS);
  await pass(back + ROTATION_MS - 1);
  expect(g.round!.state).toBe('Safe period');
  await pass(back + ROTATION_MS);
  expect(g.round).toMatchObject({ state: 'Final arena', currentRotation: 9 });
});

it('Undo Start Final arena is offered while Paused from play, and Resume then deals Targets', () => {
  let g = apply(game(), startFinalArena(game(), NOW));
  g = apply(g, pause(g, NOW));
  g = apply(g, undoStartFinalArena(g));
  expect(g.round).toMatchObject({ state: 'Paused', arenaRequestedAt: null });
  expect(apply(g, resume(g, NOW + 60_000, Math.random)).round!.state).toBe('In play');
  const held = game({ state: 'Paused', pausedFrom: 'In play', arenaRequestedAt: NOW } as Partial<Round>, { '3': p('dead') });
  expect(undoStartFinalArena(held)).toEqual({ refusal: 'The living count is at the trigger number: the Final arena stays on.' });
});

it('the TV board Safe period row: the line without its emoji, the countdown to the Final arena, Top Kills final, every Zone struck through', () => {
  const g = apply(game({ arenaRequestedAt: NOW }), rotationStep(game({ arenaRequestedAt: NOW }), 4, Math.random));
  const names = Object.fromEntries(roster.map((r) => [r.id, r.name]));
  expect(boardView({ ...g, names }, NOW)).toMatchObject({
    announcement: 'Ceasefire. No Kills for 5 minutes. Every Zone is closed. Get to the Basketball Court: the Final arena is next.',
    timerEndsAt: NOW + 5 * ROTATION_MS,
    caption: 'until the Final arena',
    topKills: [{ name: 'Ana L', kills: 1 }],
    final: true,
    zones: [{ name: 'Field', closed: true }, { name: 'Hall', closed: true }, { name: 'Courtyard', closed: true }],
  });
  expect(boardView({ ...game(), names }, NOW).final).toBe(false);
});
