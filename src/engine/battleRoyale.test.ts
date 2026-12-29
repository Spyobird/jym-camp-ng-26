import { expect, it } from 'vitest';
import { backOn, newTarget, resultBattleRoyale, resultCalledEarly, revived, roundStartBattleRoyale, safePeriod, wrapUp } from '../bot/messages.ts';
import { battleRoyaleRefusal, reviveAndReopen, startBattleRoyale } from './battleRoyale.ts';
import { boardView } from './board.ts';
import { markReturned } from './corrections.ts';
import { recordDeath } from './death.ts';
import { enterDeath } from './hqEntry.ts';
import { livingCount, stopAtLastAlive } from './living.ts';
import { pause, resume } from './pause.ts';
import { targetOf } from './ring.ts';
import { rotationStep } from './round.ts';
import type { BattleRoyaleSettings, Game, Outcome, Participant, Round } from './round.ts';
import { removePlayer } from './roster.ts';
import { scan } from './scan.ts';
import { confirmResult, enterWrapUp } from './wrapUp.ts';

const NOW = Date.UTC(2026, 11, 8, 20, 0);
const MIN = 60_000;
const roster = ['Ana L', 'Ben K', 'Cal W', 'Dee M', 'Eve P'].map((name, i) => ({ id: String(i + 1), name, chatId: 101 + i }));
const p = (state: Participant['state'], kills = 0): Participant => ({ state, kills, recentHitmen: [] });
const settings: BattleRoyaleSettings = { zones: [{ name: 'Field', closesOnRotation: 3 }, { name: 'Hall', closesOnRotation: 5 }], arenaTriggerCount: 4, arenaName: 'Basketball Court' };
const round = (over: Partial<Round> = {}) =>
  ({ mode: 'Battle Royale', settings, state: 'In play', startedAt: NOW, anchorAt: NOW, anchorRotation: 0, currentRotation: 4, ring: ['1', '2', '3'], ...over }) as Round;
// Ana, Ben and Cal In ring; Dee an NPC; Eve Not in this Round (joined after Start: no participant).
const game = (over: Partial<Game> = {}): Game => ({
  config: { currentRoundId: 'r1' },
  round: round(),
  participants: { '1': p('alive', 1), '2': p('alive'), '3': p('alive'), '4': p('dead') },
  roster,
  deaths: { d4: { playerId: '4', pullerId: '1', source: 'HQ', recordedAt: NOW, rotation: 1 } },
  ...over,
});

// Applies an outcome as runCommand would: participants merged one level deep, a null death deleted.
function apply(g: Game, o: Outcome): Game {
  if ('refusal' in o) throw new Error(o.refusal);
  const participants = { ...g.participants };
  for (const [id, w] of Object.entries(o.participants ?? {})) participants[id] = { ...participants[id], ...w };
  const deaths = Object.fromEntries(Object.entries({ ...g.deaths, ...o.deaths }).filter(([, d]) => d)) as Game['deaths'];
  const roster = g.roster.filter((r) => o.players?.[r.id]?.onRoster !== false);
  return { ...g, round: { ...g.round!, ...o.round } as Round, participants, deaths, roster };
}
const hq = (g: Game, playerId: string) => apply(g, enterDeath(g, { playerId, pullerId: null, at: NOW + MIN }));
const texts = (o: Outcome) => ('refusal' in o ? [] : o.messages).map((m) => [m.playerId, m.text]);
const everyone = (text: string, ids = ['1', '2', '3', '4', '5']) => ids.map((id) => [id, text]);

it('setup validation: Zone names, closing Rotations and the trigger count refuse and accept as the defaults state', () => {
  const check = (over: Partial<BattleRoyaleSettings>) => battleRoyaleRefusal({ ...settings, ...over });
  expect(check({})).toBeUndefined();
  expect(check({ zones: [] })).toBeUndefined();
  expect(check({ zones: [{ name: 'Field', closesOnRotation: 3 }, { name: 'Hall', closesOnRotation: 3 }] })).toBeUndefined(); // a shared Rotation
  expect(check({ zones: [{ name: ' ', closesOnRotation: 3 }] })).toBe('Zone 1 needs a name.');
  for (const closesOnRotation of [0, -1, 2.5, NaN]) {
    expect(check({ zones: [{ name: 'Field', closesOnRotation }] })).toBe('Field must close on a whole Rotation number of at least 1.');
  }
  expect(check({ zones: [{ name: 'Field', closesOnRotation: 1 }] })).toBeUndefined();
  expect(check({ zones: [{ name: 'Field', closesOnRotation: 5 }, { name: 'Hall', closesOnRotation: 3 }] })).toBe('Hall closes before the Zone above it: list Zones in closing order.');
  expect(check({ arenaTriggerCount: 1 })).toBe('The living count that triggers the Final arena must be a whole number of at least 2.');
  expect(check({ arenaTriggerCount: 2 })).toBeUndefined();
  expect(check({ arenaName: '' })).toBe("Type the Final arena's name.");
  // Start is refused with the reason, writing nothing.
  expect(startBattleRoyale(game({ round: undefined }), { ...settings, arenaTriggerCount: 1 }, NOW, Math.random)).toEqual({
    refusal: 'The living count that triggers the Final arena must be a whole number of at least 2.',
  });
});

it('Start is refused when the Final arena trigger number is at or above the Roster count', () => {
  const start = (arenaTriggerCount: number) => startBattleRoyale(game({ round: undefined }), { ...settings, arenaTriggerCount }, NOW, Math.random);
  const refusal = 'The living count that triggers the Final arena must be below the Roster count, which is 5.';
  expect(start(6)).toEqual({ refusal });
  expect(start(5)).toEqual({ refusal });
  expect(start(4)).not.toHaveProperty('refusal');
});

it('Start is refused with fewer than three players, before any setting is checked; a running Round is still the first reason', () => {
  const start = (n: number, over: Partial<Game> = {}) => startBattleRoyale(game({ round: undefined, roster: roster.slice(0, n), ...over }), { ...settings, arenaTriggerCount: 1 }, NOW, Math.random);
  expect(start(2)).toEqual({ refusal: 'Battle Royale needs at least three players on the Roster; it has 2.' });
  expect(start(1)).toEqual({ refusal: 'Battle Royale needs at least three players on the Roster; it has 1.' });
  expect(start(2, { round: round() })).toMatchObject({ refusal: expect.stringMatching(/^A Round is already running/) });
  expect(start(3)).toEqual({ refusal: 'The living count that triggers the Final arena must be a whole number of at least 2.' });
});

it('Remove and Ask again are refused on the last living player of a last-alive Wrap-up, and on nobody else', () => {
  const participants = { '1': p('dead'), '2': p('alive', 1), '3': p('dead'), '4': p('dead') };
  const wrapped = (wrapUpReason: 'last alive' | 'end Round now') => game({ round: round({ state: 'Wrap-up', wrapUpReason, ring: ['2'] } as Partial<Round>), participants });
  for (const asked of [false, true]) {
    expect(removePlayer(wrapped('last alive'), '2', NOW, asked)).toEqual({ refusal: 'Ben K is the last one standing: confirm the result first.' });
    expect(removePlayer(wrapped('last alive'), '1', NOW, asked)).not.toHaveProperty('refusal');
    expect(removePlayer(wrapped('last alive'), '5', NOW, asked)).not.toHaveProperty('refusal'); // Not in this Round
    expect(removePlayer(wrapped('end Round now'), '2', NOW, asked)).not.toHaveProperty('refusal'); // no winner either way
  }
});

it('Start: every Roster player In ring, alive with zero Kills, Rotation zero, no time limit, each told their own Target', () => {
  const outcome = startBattleRoyale(game({ round: { ...round(), state: 'Ended' }, participants: { '1': p('dead', 4) } }), settings, NOW, Math.random);
  if ('refusal' in outcome) throw new Error(outcome.refusal);
  const ring = outcome.round!.ring!;
  expect([...ring].sort()).toEqual(['1', '2', '3', '4', '5']);
  expect(outcome.round).toMatchObject({ mode: 'Battle Royale', settings, state: 'In play', currentRotation: 0, anchorAt: NOW, anchorRotation: 0 });
  expect(outcome.round).not.toHaveProperty('endsAt');
  for (const id of ring) expect(outcome.participants![id]).toMatchObject({ state: 'alive', kills: 0 });
  expect(outcome.config).toEqual({ currentRoundId: outcome.roundId, lastSettings: { 'Battle Royale': { ...settings, rotationMinutes: 5 } } });
  const name = (id: string) => roster.find((r) => r.id === id)!.name;
  expect(texts(outcome).sort()).toEqual(ring.map((id) => [id, roundStartBattleRoyale(name(targetOf(ring, id)!), 5)]).sort());
  expect(roundStartBattleRoyale('Ben K', 5)).toBe(
    '🎯 Battle Royale is live, 47. One life, last one standing wins.\nNew Target every 5 minutes. Zones will close, so pay attention to my warnings.\nYour Target: Ben K',
  );
  // Refused while a Round is running, Wrap-up included, and with fewer than two on the Roster.
  expect(startBattleRoyale(game({ round: round({ state: 'Wrap-up', wrapUpReason: 'last alive' } as Partial<Round>) }), settings, NOW, Math.random)).toHaveProperty('refusal');
  expect(startBattleRoyale(game({ round: undefined, roster: roster.slice(0, 1) }), settings, NOW, Math.random)).toHaveProperty('refusal');
});

it('the living count: deaths and Removes lower it, Revive raises it at once; Not in this Round players are not counted', () => {
  let g = game();
  expect(livingCount(g.participants)).toBe(3); // Dee is an NPC, Eve has no participant
  g = hq(g, '1');
  expect(livingCount(g.participants)).toBe(2);
  g = apply(g, reviveAndReopen(g, '1', NOW, Math.random));
  expect(livingCount(g.participants)).toBe(3);
  expect(g.participants['1'].state).toBe('waiting');
  g = apply(g, removePlayer(g, '1', NOW)); // a Waiting player counts too
  expect(livingCount(g.participants)).toBe(2);
  g = apply(g, removePlayer(g, '5', NOW)); // Not in this Round: nothing changes
  expect(livingCount(g.participants)).toBe(2);
});

it('a death that leaves one living player in Playing, Paused or Safe period enters Wrap-up (last alive); everyone is told', () => {
  const two = { '1': p('alive', 1), '2': p('alive'), '3': p('dead'), '4': p('dead') };
  for (const phase of [{ state: 'In play' }, { state: 'Paused', pausedFrom: 'In play', pausedAt: NOW }, { state: 'Safe period' }] as Partial<Round>[]) {
    const g = game({ round: round({ ...phase, ring: ['1', '2'] }), participants: two });
    const outcome = enterDeath(g, { playerId: '2', pullerId: '1', at: NOW + MIN });
    expect(apply(g, outcome).round).toMatchObject({ state: 'Wrap-up', wrapUpReason: 'last alive' });
    expect(texts(outcome).slice(-5)).toEqual(everyone(wrapUp()));
    if (phase.state === 'Paused') expect(apply(g, outcome).round!.pausedAt).toBeNull();
  }
  // By scan, in Playing.
  const code = { token: 't', owner: '2', hitman: '1', round: 'r1', mintedAt: NOW, state: 'live' as const };
  const g = game({ round: round({ ring: ['1', '2'] }), participants: two, code });
  const scanned = scan(g, { scannerId: '1', scannerChatId: 101, tapAt: NOW, now: NOW });
  expect(apply(g, scanned).round).toMatchObject({ state: 'Wrap-up', wrapUpReason: 'last alive' });
  expect(texts(scanned)[0]).toEqual(['2', "💀 You're down, 47.\nReport back to HQ. You're an NPC for the rest of this Round: sash stays on, and you can't kill or be killed."]);
  // Two still living: play goes on.
  expect(hq(game(), '2').round!.state).toBe('In play');
});

it('the same death in the Final arena does not end play', () => {
  const g = game({ round: round({ state: 'Final arena', ring: ['1', '2'] }), participants: { '1': p('alive'), '2': p('alive') } });
  const recorded = recordDeath(g, { playerId: '2', pullerId: null, source: 'arena', at: NOW });
  if ('refusal' in recorded) throw new Error(recorded.refusal);
  const { kills: _k, hitmanId: _h, inheritedTargetId: _t, ...outcome } = recorded;
  expect(stopAtLastAlive(g, outcome, NOW)).toEqual(outcome);
});

it('a Remove of the second-last living player enters Wrap-up; the removed player is not sent the Wrap-up message', () => {
  const g = game({ round: round({ ring: ['1', '2'] }), participants: { '1': p('alive'), '2': p('alive'), '3': p('dead'), '4': p('dead') } });
  const outcome = removePlayer(g, '2', NOW);
  expect(apply(g, outcome).round).toMatchObject({ state: 'Wrap-up', wrapUpReason: 'last alive', ring: ['1'] });
  expect(texts(outcome).filter(([, text]) => text === wrapUp())).toEqual(everyone(wrapUp(), ['1', '3', '4', '5']));
});

it('a Revive in a last-alive Wrap-up reopens play at Rotation n + 1 with the revived player In ring; End Round now never reopens', () => {
  // Ben (2) is the last alive; Cal (3) was pulled at Rotation 4 and is revived.
  const deaths = { d3: { playerId: '3', pullerId: '2', source: 'HQ' as const, recordedAt: NOW, rotation: 4 } };
  const participants = { '1': p('dead'), '2': p('alive', 1), '3': p('dead'), '4': p('dead') };
  const g = game({ round: round({ state: 'Wrap-up', wrapUpReason: 'last alive', ring: ['2'] } as Partial<Round>), participants, deaths });
  const R = NOW + 7 * MIN;
  const outcome = reviveAndReopen(g, '3', R, Math.random);
  const after = apply(g, outcome);
  expect(after.round).toMatchObject({ state: 'In play', anchorAt: R, anchorRotation: 5, currentRotation: 5 });
  expect([...after.round!.ring].sort()).toEqual(['2', '3']);
  expect(after.participants['3'].state).toBe('alive');
  expect(after.participants['2'].kills).toBe(0); // the Kill went with the death
  expect(after.deaths).toEqual({}); // Cal's death is struck
  // The revived player reads the Revive message first; then the Resume message, with a Target for the two in the ring.
  expect(texts(outcome)[0]).toEqual(['3', revived(false)]); // their Target is in the next message, not at a later Rotation
  expect(texts(outcome).slice(1).sort()).toEqual([
    ...everyone(backOn(), ['1', '4', '5']),
    ['2', `${backOn()}\n${newTarget('Cal W')}`],
    ['3', `${backOn()}\n${newTarget('Ben K')}`],
  ].sort());

  const early = game({ round: round({ state: 'Wrap-up', wrapUpReason: 'end Round now', ring: ['2'] } as Partial<Round>), participants, deaths });
  const notReopened = apply(early, reviveAndReopen(early, '3', R, Math.random));
  expect(notReopened.round).toMatchObject({ state: 'Wrap-up', currentRotation: 4 });
  expect(notReopened.participants['3'].state).toBe('waiting');

  // A Wrap-up reached in the Safe period reopens into the Safe period, not Targets; the Final arena is due at the tick after.
  const frozen = game({ round: round({ state: 'Wrap-up', wrapUpReason: 'last alive', ring: ['2'], scoreboardFrozen: true } as Partial<Round>), participants, deaths });
  const reopened = reviveAndReopen(frozen, '3', R, Math.random);
  expect(apply(frozen, reopened).round).toMatchObject({ state: 'Safe period', arenaRequestedAt: null, currentRotation: 5 });
  expect(texts(reopened)[0]).toEqual(['3', "🕶 HQ has struck your death from the record. You're alive, 47."]);
  expect(texts(reopened).slice(1)).toEqual(everyone(`${backOn()}\n${safePeriod('Basketball Court', 5)}`));
});

it('an NPC is never put in the ring at a tick and never sent a Target, through Pause and Resume too', () => {
  let g = game();
  const step = rotationStep(g, 5, Math.random);
  expect(apply(g, step).round!.ring).not.toContain('4');
  expect(texts(step).map(([id]) => id)).not.toContain('4');
  g = apply(g, pause(g, NOW + MIN));
  const resumed = resume(g, NOW + 2 * MIN, Math.random);
  expect(apply(g, resumed).round!.ring).not.toContain('4');
  expect(texts(resumed).filter(([id]) => id === '4')).toEqual([['4', backOn()]]);
  expect(apply(g, resumed).round).not.toHaveProperty('endsAt'); // no time limit to shift
});

it('Battle Royale has no Returned', () => {
  expect(markReturned(game(), '4', NOW)).toEqual({ refusal: 'Battle Royale has no Returned: an NPC stays dead unless revived.' });
});

it('the result: the winner named on last alive, no winner on End Round now; nobody living is refused', () => {
  const lastAlive = game({ round: round({ state: 'Wrap-up', wrapUpReason: 'last alive', ring: ['3'] } as Partial<Round>), participants: { '1': p('dead'), '2': p('removed'), '3': p('alive') } });
  const won = confirmResult(lastAlive);
  expect(apply(lastAlive, won).round).toMatchObject({ state: 'Ended', result: { winnerId: '3' } });
  expect(texts(won)).toEqual(everyone(resultBattleRoyale('Cal W')));
  expect(resultBattleRoyale('Cal W')).toBe('🏆 Round over. Last one standing: Cal W.');

  const early = apply(game(), enterWrapUp(game(), 'end Round now', NOW));
  const called = confirmResult(early);
  expect(apply(early, called).round).toMatchObject({ state: 'Ended', result: { winnerId: null } });
  expect(texts(called)).toEqual(everyone(resultCalledEarly()));
  expect(resultCalledEarly()).toBe('⏹ Round over. Called early, no winner.');

  const nobody = { ...lastAlive, participants: { ...lastAlive.participants, '3': p('dead') } };
  expect(confirmResult(nobody)).toEqual({ refusal: 'Nobody is living: Revive the last one standing before you confirm.' });
});

it('the TV board: "N of M alive" in Battle Royale, M being the players In ring at Start; the winner or no winner once confirmed', () => {
  const names = Object.fromEntries(roster.map((r) => [r.id, r.name]));
  const view = boardView({ round: round(), participants: { ...game().participants, '5': p('removed') }, names }, NOW);
  expect(view.countAlive).toBe('3 of 5 alive');
  expect(JSON.stringify(view)).not.toMatch(/dead|NPC|Dee M/);
  expect(boardView({ round: round({ state: 'Ended', result: { winnerId: '3' } }), participants: {}, names }, NOW)).toMatchObject({
    announcement: 'Round over. Last one standing: Cal W.',
    countAlive: null,
  });
  expect(boardView({ round: round({ state: 'Ended', result: { winnerId: null } }), participants: {}, names }, NOW).announcement).toBe('Round over. Called early, no winner.');
});
