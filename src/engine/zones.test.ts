import { expect, it } from 'vitest';
import { backOn, roundStartBattleRoyale } from '../bot/messages.ts';
import { startBattleRoyale } from './battleRoyale.ts';
import { boardView } from './board.ts';
import { ROTATION_MS, dueTick } from './clock.ts';
import { pause, resume } from './pause.ts';
import { targetOf } from './ring.ts';
import { rotationStep } from './round.ts';
import type { BattleRoyaleSettings, Game, Outcome, Participant, Round, ZoneState } from './round.ts';
import { closeZoneEarly, holdZone, zoneStep } from './zones.ts';

const NOW = Date.UTC(2026, 11, 8, 20, 0);
const roster = ['Ana L', 'Ben K', 'Cal W', 'Dee M', 'Eve P'].map((name, i) => ({ id: String(i + 1), name, chatId: 101 + i, entryId: `e${i + 1}` }));
const name = (id: string) => roster.find((r) => r.id === id)!.name;
const p = (state: Participant['state']): Participant => ({ state, kills: 0, recentHitmen: [] });
const zone = (name: string, closesOnRotation: number, over: Partial<ZoneState> = {}): ZoneState => ({ name, closesOnRotation, warned: null, closed: null, ...over });
const zones = () => [zone('Field', 3), zone('Hall', 5), zone('Courtyard', 7)];
const settings: BattleRoyaleSettings = { zones: [], arenaTriggerCount: 2, arenaName: 'Basketball Court' };
// Ana, Ben and Cal In ring; Dee an NPC; Eve Not in this Round.
const game = (over: Partial<Round> = {}): Game => ({
  config: { currentRoundId: 'r1' },
  round: { mode: 'Battle Royale', settings, state: 'In play', startedAt: NOW, anchorAt: NOW, anchorRotation: 0, currentRotation: 1, ring: ['1', '2', '3'], zones: zones(), ...over } as Round,
  participants: { '1': p('alive'), '2': p('alive'), '3': p('alive'), '4': p('dead') },
  roster,
});
const ok = (o: Outcome) => {
  if ('refusal' in o) throw new Error(o.refusal);
  return o;
};
const apply = (g: Game, o: Outcome): Game => ({ ...g, round: { ...g.round!, ...ok(o).round } as Round });
const step = (g: Game, r: number) => ok(rotationStep(g, r, Math.random));
const textOf = (o: Outcome, id: string) => ok(o).messages.filter((m) => m.playerId === id).map((m) => m.text);

it('step r closes the Zone closing on r and warns the Zone closing on r + 1, closure line first', () => {
  const g = game({ currentRotation: 2, zones: [zone('Field', 3, { warned: 2 }), zone('Hall', 4), zone('Courtyard', 7)] });
  const o = step(g, 3);
  expect(o.round!.zones).toEqual([zone('Field', 3, { warned: 2, closed: 3 }), zone('Hall', 4, { warned: 3 }), zone('Courtyard', 7)]);
  expect(textOf(o, '4')).toEqual(['⛔ Field is closed. Still open: Hall, Courtyard.\n⚠️ Hall closes in 5 minutes. Begin your evac now, 47.']);
  expect(textOf(o, '1')).toEqual([`⛔ Field is closed. Still open: Hall, Courtyard.\n⚠️ Hall closes in 5 minutes. Begin your evac now, 47.\n🎯 New Target\n${name(targetOf(o.round!.ring!, '1')!)}`]);
  // A step with no Zone event sends Targets only.
  expect(textOf(step(game({ currentRotation: 3, zones: [zone('Courtyard', 7)] }), 4), '1')[0]).toMatch(/^🎯 47, here is your new target:\n/);
});

it('players in the ring get the Zone lines then their Target in one message; the NPC and the Not in this Round player get the lines only', () => {
  const o = step(game({ currentRotation: 1 }), 2);
  const ring = o.round!.ring!;
  for (const id of ['1', '2', '3']) expect(textOf(o, id)).toEqual([`⚠️ Field closes in 5 minutes. Begin your evac now, 47.\n🎯 New Target\n${name(targetOf(ring, id)!)}`]);
  for (const id of ['1', '2', '3']) expect(ok(o).messages.find((m) => m.playerId === id)?.photoEntryId).toBe(`e${targetOf(ring, id)}`); // the Target's photo
  for (const id of ['4', '5']) expect(ok(o).messages.filter((m) => m.playerId === id)).toEqual([{ playerId: id, roundId: 'r1', chatId: Number(id) + 100, text: '⚠️ Field closes in 5 minutes. Begin your evac now, 47.' }]);
});

it('a Zone closing on Rotation 1 is warned in the Round start message', () => {
  const o = ok(startBattleRoyale({ ...game(), round: undefined }, { ...settings, zones: [{ name: 'Field', closesOnRotation: 1 }, { name: 'Hall', closesOnRotation: 2 }] }, NOW, Math.random));
  expect(o.round!.zones).toEqual([zone('Field', 1, { warned: 0 }), zone('Hall', 2)]);
  const ring = o.round!.ring!;
  for (const id of ring) expect(textOf(o, id)).toEqual([`⚠️ Field closes in 5 minutes. Begin your evac now, 47.\n${roundStartBattleRoyale(name(targetOf(ring, id)!), 5)}`]);
});

it('the multi-Zone and last-Zone lines (defaults)', () => {
  const both = zoneStep([zone('Field', 2), zone('Hall', 2), zone('Courtyard', 3), zone('Gym', 3)], 2, 5);
  expect(both.lines).toEqual(['⛔ Field and Hall are closed. Still open: Courtyard, Gym.', '⚠️ Courtyard and Gym close in 5 minutes. Begin your evac now, 47.']);
  expect(zoneStep([zone('Field', 1, { closed: 1 }), zone('Courtyard', 4)], 4, 5).lines).toEqual(['⛔ Courtyard is closed. No Zones left open.']);
});

it('a collapsed step after an outage closes every open Zone due by r in one line and warns those at r + 1', () => {
  const o = step(game({ currentRotation: 2 }), 6);
  expect(o.round!.zones!.map((z) => [z.closed, z.warned])).toEqual([[6, null], [6, null], [null, 6]]);
  expect(textOf(o, '4')).toEqual(['⛔ Field and Hall are closed. Still open: Courtyard.\n⚠️ Courtyard closes in 5 minutes. Begin your evac now, 47.']);
});

it('Close Zone early: the next Zone closes at currentRotation + 2; later Zones unchanged; refused once its warning is out', () => {
  const o = closeZoneEarly(game({ zones: [zone('Field', 1, { closed: 1 }), zone('Hall', 5), zone('Courtyard', 7)] }));
  expect(ok(o)).toEqual({ roundId: 'r1', round: { zones: [zone('Field', 1, { closed: 1 }), zone('Hall', 3), zone('Courtyard', 7)] }, messages: [] });
  // Warned at 1, closed at 3: never instant.
  const g = apply(game(), o);
  expect(step(g, 2).round!.zones![1]).toEqual(zone('Hall', 3, { warned: 2 }));
  expect(closeZoneEarly(apply(g, step(g, 2)))).toEqual({ refusal: "Hall's warning is already out: it closes at Rotation 3." });
  expect(closeZoneEarly(game({ currentRotation: 1 }))).toEqual({ refusal: 'Field already closes at Rotation 3, the earliest it can.' });
  expect(closeZoneEarly(game({ state: 'Paused', pausedFrom: 'In play' } as Partial<Round>))).toEqual({ refusal: 'Not offered: the Round is Paused.' });
});

it('Hold Zone: each press moves the next Zone and every later one by one; a held warned Zone is warned again', () => {
  let g = game({ currentRotation: 2, zones: [zone('Field', 3, { warned: 2 }), zone('Hall', 5), zone('Courtyard', 7)] });
  g = apply(g, holdZone(g));
  g = apply(g, holdZone(g));
  expect(g.round!.zones).toEqual([zone('Field', 5), zone('Hall', 7), zone('Courtyard', 9)]);
  // No closure at 3; warned again at 4, closed at 5.
  g = apply(g, step(g, 3));
  expect(g.round!.zones![0]).toEqual(zone('Field', 5));
  g = apply(g, step(g, 4));
  expect(g.round!.zones![0]).toEqual(zone('Field', 5, { warned: 4 }));
  expect(step(g, 5).round!.zones![0]).toEqual(zone('Field', 5, { warned: 4, closed: 5 }));
});

it('after a Pause and Resume the next Zone closes on the same Rotation number, a Rotation after the resume in wall-clock time', () => {
  // Field closes on 3. Paused during Rotation 1, resumed 20 minutes later: Rotation 2 fires at once and warns Field.
  let g = game({ currentRotation: 1 });
  g = apply(g, pause(g, NOW + 6 * 60_000));
  const resumedAt = NOW + 26 * 60_000;
  const resumed = resume(g, resumedAt, Math.random);
  g = apply(g, resumed);
  expect(textOf(resumed, '4')).toEqual([`${backOn()}\n⚠️ Field closes in 5 minutes. Begin your evac now, 47.`]);
  expect(dueTick(g.round!, resumedAt + ROTATION_MS - 1)).toBeNull();
  expect(dueTick(g.round!, resumedAt + ROTATION_MS)).toBe(3);
  expect(step(g, 3).round!.zones![0].closed).toBe(3);
});

it('board: the Zone list with the warned Zone highlighted and closed Zones struck through, and the announcement of this Rotation only', () => {
  const view = (r: Partial<Round>) => boardView({ round: game(r).round, participants: {}, names: {} }, NOW);
  const warning = view({ currentRotation: 2, zones: [zone('Field', 3, { warned: 2 }), zone('Hall', 5)] });
  expect(warning.announcement).toBe('Field closes at the next Rotation');
  expect(warning.zones).toEqual([{ name: 'Field', closed: false, next: true }, { name: 'Hall', closed: false, next: false }]);
  const closure = view({ currentRotation: 3, zones: [zone('Field', 3, { warned: 2, closed: 3 }), zone('Hall', 5), zone('Courtyard', 7)] });
  expect(closure.announcement).toBe('Field is CLOSED. Still open: Hall, Courtyard');
  expect(closure.zones![0]).toEqual({ name: 'Field', closed: true, next: false });
  // Cleared at the next tick; struck through still.
  const later = view({ currentRotation: 4, zones: [zone('Field', 3, { warned: 2, closed: 3 }), zone('Hall', 5, { warned: 4 })] });
  expect(later.announcement).toBe('Hall closes at the next Rotation');
  expect(view({ currentRotation: 5, zones: [zone('Field', 3, { warned: 2, closed: 3 })] }).announcement).toBeNull();
  expect(view({ currentRotation: 5, zones: [zone('Field', 5, { warned: 4, closed: 5 })] }).announcement).toBe('Field is CLOSED. No Zones left open');
  expect(boardView({ round: { ...game().round!, mode: 'Deathmatch', zones: undefined, endsAt: NOW + 3_600_000 }, participants: {}, names: {} }, NOW).zones).toBeNull();
});
