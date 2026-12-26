import { expect, it } from 'vitest';
import { boardView } from './board.ts';
import { bonusKill, changePuller, revive } from './corrections.ts';
import { enterDeath } from './hqEntry.ts';
import { rotationStep } from './round.ts';
import type { Death, Game, Outcome, Participant, Round } from './round.ts';
import { confirmResult, rankDeathmatch } from './wrapUp.ts';

// Bonus Kills (ticket 52, ADR 0006): a GM adds to a player's running Kill count; everything that reads Kills sees them.
const NOW = Date.UTC(2026, 11, 26, 20, 0);
const p = (state: Participant['state'], kills = 0): Participant => ({ state, kills, recentHitmen: [] });
// Top ring 1 -> 2 -> 3; rest loop 4 -> 5 -> 6 -> 7. 8 is dead, 9 waiting, 10 removed (off the Roster), 11 on the Roster but not in this Round.
const round = (over: Partial<Round> = {}) =>
  ({
    mode: 'Deathmatch', state: 'In play', settings: { timeLimitMinutes: 45, topRingSize: 3, topRingSplitAt: 5 }, anchorAt: NOW, anchorRotation: 0,
    currentRotation: 4, endsAt: NOW + 45 * 60_000, ring: ['1', '2', '3', '4', '5', '6', '7'], topCount: 3, ...over,
  }) as Round;
// Ana (1) pulled Hal (8) three times; Hal is dead from the last.
const death = (rotation: number): Death => ({ playerId: '8', pullerId: '1', source: 'HQ', recordedAt: NOW + rotation, rotation });
const game = (over: Partial<Game> = {}): Game => ({
  config: { currentRoundId: 'r1' },
  round: round(),
  participants: {
    ...Object.fromEntries(['2', '3', '4', '5', '6', '7'].map((id) => [id, p('alive')])),
    '1': p('alive', 3), '8': p('dead'), '9': p('waiting'), '10': p('removed'),
  },
  roster: ['Ana L', 'Ben K', 'Cal M', 'Dee M', 'Eve P', 'Fay R', 'Gus T', 'Hal W', 'Ivy N', 'Jo P', 'Kim O']
    .map((name, i) => ({ id: String(i + 1), name, chatId: 101 + i }))
    .filter((r) => r.id !== '10'),
  deaths: { d1: death(1), d2: death(2), d3: death(3) },
  names: { '10': 'Jo P' },
  ...over,
});

// Applies an outcome as runCommand would: merges participants one level deep, a null death is deleted.
function apply(g: Game, o: Outcome): Game {
  if ('refusal' in o) throw new Error(o.refusal);
  const participants = { ...g.participants };
  for (const [id, w] of Object.entries(o.participants ?? {})) participants[id] = { ...participants[id], ...w };
  const deaths = Object.fromEntries(Object.entries({ ...g.deaths, ...o.deaths }).filter(([, d]) => d)) as Game['deaths'];
  return { ...g, round: { ...g.round!, ...o.round } as Round, participants, deaths };
}
const ok = (o: Outcome) => {
  if ('refusal' in o) throw new Error(o.refusal);
  return o;
};

it('+2 to an alive player raises their count by 2, writes no death and no ring, and tells them the new count', () => {
  const outcome = bonusKill(game(), '4', 2);
  expect(outcome).toEqual({
    roundId: 'r1',
    participants: { '4': { kills: 2 } },
    messages: [{ playerId: '4', roundId: 'r1', chatId: 104, text: "✅ HQ credits you 2 for the side job. That's 2. Keep going, 47." }],
  });
});

it('a dead player, an NPC and a waiting player can be awarded; a removed player, one not in this Round and no Round are refused', () => {
  expect(bonusKill(game(), '8', 1)).toMatchObject({ participants: { '8': { kills: 1 } } });
  expect(bonusKill(game({ round: round({ mode: 'Battle Royale' }) }), '8', 1)).toMatchObject({ participants: { '8': { kills: 1 } } });
  expect(bonusKill(game(), '9', 1)).toMatchObject({ participants: { '9': { kills: 1 } } });
  expect(bonusKill(game(), '10', 1)).toEqual({ refusal: 'No Bonus Kill: Jo P is removed.' });
  expect(bonusKill(game(), '11', 1)).toEqual({ refusal: 'No Bonus Kill: Kim O is not in this Round.' });
  expect(bonusKill(game({ round: round({ state: 'Ended' }) }), '1', 1)).toEqual({ refusal: 'Not offered: the Round is No Round.' });
  expect(bonusKill(game({ round: undefined }), '1', 1)).toEqual({ refusal: 'Not offered: the Round is No Round.' });
});

it('0, 11, −11 and 1.5 are refused', () => {
  for (const amount of [0, 11, -11, 1.5]) expect(bonusKill(game(), '1', amount)).toEqual({ refusal: 'A Bonus Kill is a whole number from −10 to 10, not 0.' });
});

it('a player with 3 death Kills and 2 bonus can take back 2 but not 3', () => {
  const g = apply(game(), bonusKill(game(), '1', 2));
  expect(g.participants['1'].kills).toBe(5);
  expect(bonusKill(g, '1', -3)).toEqual({ refusal: 'Only 2 Bonus Kills to take back.' });
  expect(bonusKill(game(), '1', -1)).toEqual({ refusal: 'Only 0 Bonus Kills to take back.' });
  const back = bonusKill(g, '1', -2);
  expect(back).toMatchObject({ participants: { '1': { kills: 3 } }, messages: [{ text: "✅ Correction from HQ: 2 taken off your count. You're back to 3." }] });
});

it('Bonus Kills survive a later Change puller, a Revive on a death they pulled and a later death: the count moves by one only', () => {
  let g = apply(game(), bonusKill(game(), '1', 2)); // 3 death Kills + 2
  g = apply(g, changePuller(g, { deathId: 'd1', pullerId: '2' }));
  expect(g.participants['1'].kills).toBe(4);
  g = apply(g, revive(g, '8'));
  expect(g.participants['1'].kills).toBe(3); // 1 death Kill left + the 2 bonus
  // A death recorded after the award adds one; a writer that recounted Kills from deaths would wipe the bonus here.
  g = apply(g, enterDeath(g, { playerId: '4', pullerId: '1', at: NOW + 10 }));
  expect(g.participants['1'].kills).toBe(4); // 2 death Kills + the 2 bonus
  expect(bonusKill(g, '1', -2)).toMatchObject({ participants: { '1': { kills: 2 } } });
  expect(bonusKill(g, '1', -3)).toEqual({ refusal: 'Only 2 Bonus Kills to take back.' });
});

it("Bonus Kills count in the board's Top Kills, the Deathmatch result and the Top ring split at the next Rotation", () => {
  const g = apply(game(), bonusKill(game(), '7', 5)); // Gus, in the rest loop, now leads Ana's 3
  const names = Object.fromEntries(g.roster.map((r) => [r.id, r.name]));
  expect(boardView({ ...g, participants: g.participants, names }, NOW).topKills.slice(0, 2)).toEqual([{ name: 'Gus T', kills: 5 }, { name: 'Ana L', kills: 3 }]);
  expect(rankDeathmatch(g).slice(0, 2)).toMatchObject([{ playerId: '7', kills: 5, position: 1 }, { playerId: '1', kills: 3, position: 2 }]);
  // Ben and Cal at 1 would hold the Top ring with Ana but for Gus's Bonus Kills.
  const g1 = { ...g, participants: { ...g.participants, '2': p('alive', 1), '3': p('alive', 1) } };
  const step = ok(rotationStep(g1, 5, Math.random));
  expect(step.round!.ring!.slice(0, 3)).toEqual(expect.arrayContaining(['1', '7']));
  expect(step.round!.ring!.slice(0, 3)).not.toEqual(expect.arrayContaining(['2', '3']));
});

it('an award in a Battle Royale Safe period changes the count and not the winner', () => {
  const br = game({
    round: round({ mode: 'Battle Royale', state: 'Safe period', ring: ['2'], topCount: undefined }),
    participants: { '1': p('dead', 0), '2': p('alive', 1) },
    deaths: { d1: { playerId: '1', pullerId: '2', source: 'HQ', recordedAt: NOW, rotation: 3 } },
  });
  const g = apply(br, bonusKill(br, '1', 4));
  expect(g.participants['1'].kills).toBe(4);
  const arena = { ...g, round: { ...g.round!, state: 'Final arena' } as Round };
  expect(confirmResult(arena)).toMatchObject({ round: { state: 'Ended', result: { winnerId: '2' } } });
});
