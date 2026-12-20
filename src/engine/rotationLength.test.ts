import { expect, it } from 'vitest';
import { startBattleRoyale } from './battleRoyale.ts';
import { boardView } from './board.ts';
import { countdownEnd, dueIndex, dueTick, tickMayFire, tickTime } from './clock.ts';
import { rotationStep, startDeathmatch } from './round.ts';
import type { BattleRoyaleSettings, Game, Outcome, Round } from './round.ts';

// The Rotation length as a Round setting (ticket 49).
const NOW = Date.UTC(2026, 11, 9, 20, 0);
const MIN = 60_000;
const roster = ['Ana L', 'Ben K', 'Cal W'].map((name, i) => ({ id: String(i + 1), name, chatId: 101 + i, entryId: `e${i + 1}` }));
const game = (): Game => ({ participants: {}, roster });
const ok = (o: Outcome) => {
  if ('refusal' in o) throw new Error(o.refusal);
  return o;
};
const RANGE = 'The Rotation length must be a whole number of minutes from 1 to 15.';
const br = (over: Partial<BattleRoyaleSettings> = {}): BattleRoyaleSettings => ({ zones: [{ name: 'Field', closesOnRotation: 1 }], arenaTriggerCount: 2, arenaName: 'Court', ...over });

it('the grid ticks at the length stored on the Round; a Round with none stored ticks every five minutes', () => {
  const two = { anchorAt: NOW, anchorRotation: 3, currentRotation: 3, state: 'In play' as const, settings: { rotationMinutes: 2 } };
  expect(dueIndex(two, NOW + 2 * MIN - 1)).toBe(3);
  expect(dueIndex(two, NOW + 2 * MIN)).toBe(4);
  expect(tickTime(two, 5)).toBe(NOW + 4 * MIN);
  expect(countdownEnd(two)).toBe(NOW + 2 * MIN);
  expect(dueTick(two, NOW + 2 * MIN)).toBe(4);
  expect(tickMayFire({ ...two, endsAt: NOW + 4 * MIN }, 4)).toBe(true);
  expect(tickMayFire({ ...two, endsAt: NOW + 4 * MIN }, 5)).toBe(false);

  const old = { anchorAt: NOW, anchorRotation: 0, currentRotation: 0, state: 'In play' as const, settings: { timeLimitMinutes: 30, rotationMinutes: undefined } };
  expect(dueTick(old, NOW + 5 * MIN - 1)).toBeNull();
  expect(dueTick(old, NOW + 5 * MIN)).toBe(1);
});

it('Deathmatch stores the length with the time limit, remembers it for the next setup, and names it in the Round start message', () => {
  const o = ok(startDeathmatch(game(), { timeLimitMinutes: 30, rotationMinutes: 3 }, NOW, Math.random));
  expect(o.round!.settings).toEqual({ timeLimitMinutes: 30, rotationMinutes: 3 });
  expect(o.config!.lastSettings).toEqual({ Deathmatch: { timeLimitMinutes: 30, rotationMinutes: 3 } });
  expect(o.messages[0].text).toMatch(/^🎯 Deathmatch is live, 47\. I repeat, we are live\.\n30 minutes, most Kills wins\. Expect a new Target every 3 minutes\.\n/);
  expect(dueTick(o.round as Round, NOW + 3 * MIN)).toBe(1);
});

it('a start that names no length stores five minutes', () => {
  expect(ok(startDeathmatch(game(), { timeLimitMinutes: 30 }, NOW, Math.random)).round!.settings).toEqual({ timeLimitMinutes: 30, rotationMinutes: 5 });
  const { rotationMinutes: _, ...unnamed } = br({ rotationMinutes: 1 });
  expect(ok(startBattleRoyale(game(), unnamed, NOW, Math.random)).round!.settings).toMatchObject({ rotationMinutes: 5 });
});

it('Start refuses a length that is not a whole number of minutes from 1 to 15, before any other setting is checked', () => {
  for (const rotationMinutes of [0, 16, 2.5, -1, '3' as unknown as number, null as unknown as number]) {
    expect(startDeathmatch(game(), { timeLimitMinutes: 0, rotationMinutes }, NOW, Math.random)).toEqual({ refusal: RANGE });
    expect(startBattleRoyale(game(), br({ zones: [], arenaTriggerCount: 1, rotationMinutes }), NOW, Math.random)).toEqual({ refusal: RANGE });
  }
  for (const rotationMinutes of [1, 15]) ok(startDeathmatch(game(), { timeLimitMinutes: 30, rotationMinutes }, NOW, Math.random));
});

it('Deathmatch refuses a time limit that is not longer than the Rotation length, after the time limit itself is checked', () => {
  const LONGER = 'The time limit must be longer than the Rotation length.';
  expect(startDeathmatch(game(), { timeLimitMinutes: 3, rotationMinutes: 3 }, NOW, Math.random)).toEqual({ refusal: LONGER });
  expect(startDeathmatch(game(), { timeLimitMinutes: 5 }, NOW, Math.random)).toEqual({ refusal: LONGER });
  expect(startDeathmatch(game(), { timeLimitMinutes: 0, rotationMinutes: 3 }, NOW, Math.random)).toEqual({ refusal: 'The time limit must be a whole number of minutes above zero.' });
  ok(startDeathmatch(game(), { timeLimitMinutes: 4, rotationMinutes: 3 }, NOW, Math.random)); // not a multiple: allowed
});

it('Battle Royale names the length in the Round start message, the Zone warning, the ceasefire and the board; one minute is singular', () => {
  const started = ok(startBattleRoyale(game(), br({ rotationMinutes: 1 }), NOW, Math.random));
  expect(started.round!.settings).toEqual(br({ rotationMinutes: 1 }));
  expect(started.config!.lastSettings).toEqual({ 'Battle Royale': br({ rotationMinutes: 1 }) });
  expect(started.messages[0].text).toMatch(
    /^⚠️ Field closes in 1 minute\. Begin your evac now, 47\.\n🎯 Battle Royale is live, 47\. One life, last one standing wins\.\nNew Target every 1 minute\. Zones will close, so pay attention to my warnings\.\n/,
  );

  // Rotation 1 closes the only Zone, so the Safe period starts: one Rotation of ceasefire.
  const two = ok(startBattleRoyale(game(), br({ rotationMinutes: 2 }), NOW, Math.random));
  const g: Game = { config: two.config, round: two.round as Round, participants: two.participants as Game['participants'], roster };
  const safe = ok(rotationStep(g, 1, Math.random));
  const ceasefire = 'Ceasefire. No Kills for 2 minutes. Every Zone is closed. Get to the Court: the Final arena is next.';
  expect(safe.messages[0].text).toBe(`⚠️ ${ceasefire}`);
  const round = { ...g.round!, ...safe.round, currentRotation: 1 } as Round;
  expect(boardView({ round, participants: g.participants, names: {} }, NOW + 2 * MIN)).toMatchObject({
    announcement: ceasefire,
    timerEndsAt: NOW + 4 * MIN,
  });
});
