import { describe, expect, it } from 'vitest';
import { rotationStep, startDeathmatch } from './round.ts';
import type { Game, Round } from './round.ts';
import { hitmanOf, targetOf } from './ring.ts';
import { newTargetAlone, roundStartDeathmatch } from '../bot/messages.ts';

const roster = ['Ana L', 'Ben K', 'Cy D', 'Dee M', 'Eve P'].map((name, i) => ({ id: String(i + 1), name, chatId: 100 + i, entryId: `e${i + 1}` }));
const game = (over: Partial<Game> = {}): Game => ({ participants: {}, roster, ...over });
const NOW = Date.UTC(2026, 11, 8, 19, 0);

it('every Roster player becomes an alive participant with zero Kills in one ring, nobody their own Target; anchors and endsAt set', () => {
  const outcome = startDeathmatch(game({ participants: { '1': { state: 'dead', kills: 4, recentHitmen: [] } } }), { timeLimitMinutes: 45 }, NOW, Math.random);
  if ('refusal' in outcome) throw new Error(outcome.refusal);
  const ring = outcome.round!.ring!;
  expect([...ring].sort()).toEqual(['1', '2', '3', '4', '5']);
  for (const id of ring) expect(targetOf(ring, id)).not.toBe(id);
  for (const id of ring) expect(outcome.participants![id]).toEqual({ state: 'alive', kills: 0, recentHitmen: [{ hitmanId: ring[(ring.indexOf(id) + 4) % 5], rotation: 0 }] });
  expect(outcome.round).toMatchObject({
    mode: 'Deathmatch',
    settings: { timeLimitMinutes: 45 },
    state: 'In play',
    startedAt: NOW,
    endsAt: NOW + 45 * 60_000,
    anchorAt: NOW,
    anchorRotation: 0,
    currentRotation: 0,
  });
  expect(outcome.config).toEqual({ currentRoundId: outcome.roundId, lastSettings: { Deathmatch: { timeLimitMinutes: 45, rotationMinutes: 5 } } });
});

it('sends every Roster player the Round start message with their own Target and its photo, recorded as Rotation 0', () => {
  const outcome = startDeathmatch(game(), { timeLimitMinutes: 45 }, NOW, Math.random);
  if ('refusal' in outcome) throw new Error(outcome.refusal);
  const ring = outcome.round!.ring!;
  const name = (id: string) => roster.find((p) => p.id === id)!.name;
  expect(outcome.messages.map((m) => m.playerId).sort()).toEqual(['1', '2', '3', '4', '5']);
  for (const m of outcome.messages) {
    expect(m).toEqual({
      playerId: m.playerId,
      roundId: outcome.roundId,
      chatId: roster.find((p) => p.id === m.playerId)!.chatId,
      text: roundStartDeathmatch(45, name(targetOf(ring, m.playerId)!), 5),
      targetRotation: 0,
      photoEntryId: `e${targetOf(ring, m.playerId)}`,
    });
  }
});

it('a Portal player is in the ring like anyone else, and their Target message carries chatId null', () => {
  const portal = { id: 'web-e1', name: 'Ana L', chatId: null, entryId: 'e1' };
  const outcome = startDeathmatch(game({ roster: [portal, ...roster.slice(1)] }), { timeLimitMinutes: 45 }, NOW, Math.random);
  if ('refusal' in outcome) throw new Error(outcome.refusal);
  expect(outcome.round!.ring).toContain('web-e1');
  expect(outcome.participants!['web-e1']).toMatchObject({ state: 'alive' });
  expect(outcome.messages.filter((m) => m.playerId === 'web-e1')).toMatchObject([{ chatId: null, targetRotation: 0 }]);
});

it('the Round start message fills in the time limit and has the Target name only on the last line, after "Your Target:"', () => {
  const text = roundStartDeathmatch(30, 'Ben K', 5);
  expect(text).toBe('🎯 Deathmatch is live, 47. I repeat, we are live.\n30 minutes, most Kills wins. Expect a new Target every 5 minutes.\nYour Target: Ben K');
  const lines = text.split('\n');
  expect(lines[0]).not.toContain('Ben K');
  expect(lines.at(-1)).toBe('Your Target: Ben K');
});

it('is refused with fewer than two Roster players, saying why', () => {
  expect(startDeathmatch(game({ roster: roster.slice(0, 1) }), { timeLimitMinutes: 45 }, NOW, Math.random)).toEqual({
    refusal: 'Start needs at least two players on the Roster; it has 1.',
  });
  expect(startDeathmatch(game({ roster: [] }), { timeLimitMinutes: 45 }, NOW, Math.random)).toHaveProperty('refusal');
});

it('is refused while a Round is running, Wrap-up included, saying why; allowed once the last Round is Ended', () => {
  const round = { mode: 'Deathmatch', currentRotation: 3 } as Round;
  for (const state of ['In play', 'Paused', 'Wrap-up'] as const) {
    expect(startDeathmatch(game({ round: { ...round, state } as Round }), { timeLimitMinutes: 45 }, NOW, Math.random)).toEqual({
      refusal: `A Round is already running (${state}). Start is refused until its result is confirmed.`,
    });
  }
  expect(startDeathmatch(game({ round: { ...round, state: 'Ended' } }), { timeLimitMinutes: 45 }, NOW, Math.random)).not.toHaveProperty('refusal');
});

it('refuses a time limit that is not a whole number of minutes above zero', () => {
  for (const timeLimitMinutes of [0, -5, 2.5, NaN, '45' as unknown as number, undefined as unknown as number]) {
    expect(startDeathmatch(game(), { timeLimitMinutes }, NOW, Math.random)).toEqual({
      refusal: 'The time limit must be a whole number of minutes above zero.',
    });
  }
});

describe('rotationStep', () => {
  const ringOf = (ids: string[], over: Partial<Round> = {}) =>
    ({ mode: 'Deathmatch', state: 'In play', anchorAt: NOW, anchorRotation: 0, currentRotation: 0, endsAt: NOW + 45 * 60_000, ring: ids, ...over }) as Round;
  const alive = (ids: string[]): Game['participants'] => Object.fromEntries(ids.map((id) => [id, { state: 'alive', kills: 0, recentHitmen: [] }]));
  const step = (g: Partial<Game>, due = 1) => {
    const outcome = rotationStep(game({ config: { currentRoundId: 'r' }, ...g }), due, Math.random);
    if ('refusal' in outcome) throw new Error(outcome.refusal);
    return outcome;
  };
  const name = (id: string) => roster.find((p) => p.id === id)!.name;

  it('a Waiting player joins the ring as alive and gets a Target with its photo', () => {
    const outcome = step({ round: ringOf(['1', '2', '3', '4']), participants: { ...alive(['1', '2', '3', '4']), '5': { state: 'waiting', kills: 0, recentHitmen: [] } } });
    const ring = outcome.round!.ring!;
    expect([...ring].sort()).toEqual(['1', '2', '3', '4', '5']);
    expect(outcome.participants!['5'].state).toBe('alive');
    expect(outcome.messages.find((m) => m.playerId === '5')).toEqual({ playerId: '5', roundId: 'r', chatId: 104, text: newTargetAlone(name(targetOf(ring, '5')!)), targetRotation: 1, photoEntryId: `e${targetOf(ring, '5')}` });
  });

  it('nobody keeps their previous Target in a ring of four or more; everyone gets one Target message with the name last', () => {
    for (const ids of [['1', '2', '3', '4'], ['1', '2', '3', '4', '5']]) {
      for (let i = 0; i < 100; i++) {
        const old = [...ids].sort(() => Math.random() - 0.5);
        const outcome = step({ round: ringOf(old), participants: alive(ids) });
        const ring = outcome.round!.ring!;
        for (const id of ids) expect(targetOf(ring, id)).not.toBe(targetOf(old, id));
        expect(outcome.messages.map((m) => m.playerId).sort()).toEqual(ids);
        for (const m of outcome.messages) expect(m.text).toBe(`🎯 47, here is your new target:\n${name(targetOf(ring, m.playerId)!)}`);
      }
    }
  });

  it('a ring of two: the pair each get the other as Target', () => {
    const outcome = step({ round: ringOf(['1', '2']), participants: alive(['1', '2']) });
    expect(outcome.messages.map((m) => [m.playerId, m.text]).sort()).toEqual([['1', newTargetAlone('Ben K')], ['2', newTargetAlone('Ana L')]]);
  });

  it('a ring of one: no Target message is sent, the Rotation still advances', () => {
    const outcome = step({ round: ringOf(['1']), participants: alive(['1']) }, 3);
    expect(outcome.messages).toEqual([]);
    expect(outcome.round).toEqual({ currentRotation: 3, ring: ['1'] });
  });

  it('currentRotation becomes due; recentHitmen gains an entry for due and drops entries older than due - 2', () => {
    const participants = alive(['1', '2', '3']);
    participants['1'].recentHitmen = [{ hitmanId: '2', rotation: 4 }, { hitmanId: '3', rotation: 5 }, { hitmanId: '2', rotation: 6 }];
    const outcome = step({ round: ringOf(['1', '2', '3'], { currentRotation: 6 }), participants }, 7);
    expect(outcome.round!.currentRotation).toBe(7);
    const hitman = hitmanOf(outcome.round!.ring!, '1');
    expect(outcome.participants!['1'].recentHitmen).toEqual([{ hitmanId: '3', rotation: 5 }, { hitmanId: '2', rotation: 6 }, { hitmanId: hitman, rotation: 7 }]);
  });

  it("a renamed player's new name appears in the next Rotation message", () => {
    const renamed = roster.map((p) => (p.id === '2' ? { ...p, name: 'Benji K' } : p));
    const outcome = step({ roster: renamed, round: ringOf(['1', '2']), participants: alive(['1', '2']) });
    expect(outcome.messages.find((m) => m.playerId === '1')!.text).toBe('🎯 47, here is your new target:\nBenji K');
  });

  it('is refused, writing nothing, once currentRotation has reached due or the Round no longer ticks', () => {
    expect(rotationStep(game({ round: ringOf(['1', '2'], { currentRotation: 1 }), participants: alive(['1', '2']) }), 1, Math.random)).toHaveProperty('refusal');
    for (const state of ['Paused', 'Final arena', 'Wrap-up', 'Ended'] as const) {
      expect(rotationStep(game({ round: ringOf(['1', '2'], { state } as Partial<Round>), participants: alive(['1', '2']) }), 1, Math.random)).toHaveProperty('refusal');
    }
  });
});
