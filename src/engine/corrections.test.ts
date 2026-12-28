import { expect, it } from 'vitest';
import { changePuller, markReturned, revive, undoReturned } from './corrections.ts';
import { rotationStep } from './round.ts';
import type { Death, Game, Outcome, Participant, Round } from './round.ts';

const AT = Date.UTC(2026, 11, 8, 21, 42);
const p = (state: Participant['state'], kills = 0, over: Partial<Participant> = {}): Participant => ({ state, kills, recentHitmen: [], ...over });
const round = (over: Partial<Round> = {}) => ({ mode: 'Deathmatch', state: 'In play', currentRotation: 3, ring: ['1', '3', '4'], ...over }) as Round;
// Ben K (2) has died twice: Ana (1) pulled him at Rotation 1, he was Returned, then Cal (3) pulled him at Rotation 3.
const death = (pullerId: string | null, rotation: number, source: Death['source'] = 'HQ'): Death => ({ playerId: '2', pullerId, source, recordedAt: AT + rotation, rotation });
const game = (over: Partial<Game> = {}): Game => ({
  config: { currentRoundId: 'r1' },
  round: round(),
  participants: { '1': p('alive', 1), '2': p('dead'), '3': p('alive', 1), '4': p('alive') },
  roster: ['Ana L', 'Ben K', 'Cal M', 'Dee M', 'Eve P'].map((name, i) => ({ id: String(i + 1), name, chatId: 101 + i })),
  deaths: { past: death('1', 1, 'scan'), current: death('3', 3) },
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
const texts = (o: Outcome) => ('refusal' in o ? [] : o.messages).map((m) => [m.playerId, m.text]);
const kills = (g: Game) => Object.fromEntries(Object.entries(g.participants).map(([id, x]) => [id, x.kills]));
const recorded = (g: Game, id: string) => Object.values(g.deaths!).filter((d) => d.pullerId === id).length;

it('Kill counts after A -> B, A -> "no Kill" and "no Kill" -> B, on a past death of a player who died twice', () => {
  let g = apply(game(), changePuller(game(), { deathId: 'past', pullerId: '4' })); // A -> B
  expect(kills(g)).toEqual({ '1': 0, '2': 0, '3': 1, '4': 1 });
  g = apply(g, changePuller(g, { deathId: 'past', pullerId: null })); // B -> no Kill
  expect(kills(g)).toEqual({ '1': 0, '2': 0, '3': 1, '4': 0 });
  g = apply(g, changePuller(g, { deathId: 'past', pullerId: '3' })); // no Kill -> B
  expect(kills(g)).toEqual({ '1': 0, '2': 0, '3': 2, '4': 0 });
  expect(g.deaths!.current).toEqual(death('3', 3)); // the other death is untouched
  for (const id of ['1', '3', '4']) expect(g.participants[id].kills).toBe(recorded(g, id));
});

it('Change puller tells each puller with their new count, nothing to the dead player, and leaves the ring alone', () => {
  const outcome = changePuller(game(), { deathId: 'past', pullerId: '4' });
  expect(texts(outcome)).toEqual([
    ['1', "✅ Correction from HQ: Ben K was not your Kill. You're back to 0."],
    ['4', "✅ Correction from HQ: Ben K was yours after all. That's 1."],
  ]);
  expect(outcome).not.toHaveProperty('round');
  expect(outcome).toMatchObject({ deaths: { past: { ...death('1', 1, 'scan'), pullerId: '4' } } });
});

it('Change puller credits a puller Not in this Round from the death records, without a participant', () => {
  const outcome = changePuller(game(), { deathId: 'current', pullerId: '5' });
  expect(texts(outcome)).toContainEqual(['5', "✅ Correction from HQ: Ben K was yours after all. That's 1."]);
  expect(Object.keys((outcome as { participants: object }).participants)).toEqual(['3']);
});

it('Change puller is refused on an arena death, a stale repeat, and after Confirm result', () => {
  const arena = game({ deaths: { a: death(null, 3, 'arena') } });
  expect(changePuller(arena, { deathId: 'a', pullerId: '1' })).toEqual({ refusal: 'An arena death carries no Kill.' });
  expect(changePuller(game(), { deathId: 'past', pullerId: '1' })).toEqual({ refusal: 'Already credited to Ana L.' });
  expect(changePuller(game(), { deathId: 'past', pullerId: '2' })).toEqual({ refusal: 'A player cannot pull their own sash.' });
  expect(changePuller(game({ round: round({ state: 'Ended' }) }), { deathId: 'past', pullerId: '4' })).toEqual({ refusal: 'Not offered: the Round is No Round.' });
});

it('Revive deletes the current death, lowers the puller, makes the player Waiting with the ring as it is; they join at the next tick', () => {
  const outcome = revive(game(), '2');
  expect(outcome).toMatchObject({ deaths: { current: null }, participants: { '2': { state: 'waiting', returnedAt: null }, '3': { kills: 0 } } });
  expect(outcome).not.toHaveProperty('round');
  expect(texts(outcome)).toEqual([['2', "🕶 HQ has struck your death from the record. You're alive, 47. Target arrives at the next Rotation."]]);

  const g = apply(game(), outcome);
  expect(Object.keys(g.deaths!)).toEqual(['past']);
  const tick = rotationStep(g, 4, Math.random);
  expect(tick).toMatchObject({ participants: { '2': { state: 'alive' } } });
  expect((tick as { round: Round }).round.ring).toContain('2');
});

it('Revive promises a Target only when the next Rotation will deal one', () => {
  const PLAIN = "🕶 HQ has struck your death from the record. You're alive, 47.";
  const PROMISE = `${PLAIN} Target arrives at the next Rotation.`;
  const said = (over: Partial<Round>, participants = game().participants) => (texts(revive(game({ round: round(over), participants }), '2'))[0][1]);
  const grid = { settings: { timeLimitMinutes: 20, rotationMinutes: 5 }, anchorAt: AT, anchorRotation: 3 }; // Rotation 4 is due at AT + 5 min
  expect(said({ ...grid, endsAt: AT + 6 * 60_000 })).toBe(PROMISE);
  expect(said({ ...grid, endsAt: AT + 5 * 60_000 })).toBe(PLAIN); // the time limit comes first
  expect(said({ ...grid, endsAt: AT + 5 * 60_000, state: 'Paused', pausedFrom: 'In play' })).toBe(PROMISE); // Resume deals at once
  expect(said({ state: 'Wrap-up', wrapUpReason: 'time limit' })).toBe(PLAIN);
  expect(said({ ring: [] }, { '1': p('dead'), '2': p('dead'), '3': p('dead') })).toBe(PLAIN); // alone in the ring

  const br = { mode: 'Battle Royale' as const, settings: { zones: [], arenaTriggerCount: 2, arenaName: 'Court' } };
  expect(said(br)).toBe(PROMISE);
  expect(said({ ...br, arenaRequestedAt: AT })).toBe(PLAIN); // the next Rotation starts the Safe period
  expect(said({ ...br, arenaRequestedAt: AT, state: 'Paused', pausedFrom: 'In play' })).toBe(PLAIN);
  expect(said({ ...br, zones: [{ name: 'Hall', closesOnRotation: 4, warned: 3, closed: null }] })).toBe(PLAIN); // so does the last closure
  for (const over of [{ state: 'Safe period' }, { state: 'Paused', pausedFrom: 'Safe period' }, { state: 'Final arena' }, { state: 'Wrap-up', wrapUpReason: 'end Round now' }] as Partial<Round>[]) {
    expect(said({ ...br, ...over })).toBe(PLAIN);
  }
});

it('Revive is refused after Returned; a second Revive on the same player is refused as stale', () => {
  const returned = apply(game(), markReturned(game(), '2', AT));
  expect(revive(returned, '2')).toEqual({ refusal: 'Returned: Change puller to "no Kill" is the only fix left for that death.' });
  const revived = apply(game(), revive(game(), '2'));
  expect(revive(revived, '2')).toEqual({ refusal: 'Not dead: Ben K is waiting.' });
});

it('Returned makes a dead player Waiting with a message; Undo puts them back dead, silently, until the tick puts them in the ring', () => {
  const outcome = markReturned(game(), '2', AT);
  expect(outcome).toMatchObject({ participants: { '2': { state: 'waiting', returnedAt: AT } } });
  expect(texts(outcome)).toEqual([['2', "🕶 Welcome back, 47. Stay at HQ. Your Target arrives at the next Rotation."]]);
  const returned = apply(game(), outcome);
  expect(undoReturned(returned, '2')).toEqual({ roundId: 'r1', participants: { '2': { state: 'dead', returnedAt: null } }, messages: [] });
  const paused = { ...returned, round: round({ state: 'Paused', pausedFrom: 'In play' }) };
  expect(undoReturned(paused, '2')).not.toHaveProperty('refusal');

  const ticked = apply(returned, rotationStep(returned, 4, Math.random));
  expect(undoReturned(ticked, '2')).toEqual({ refusal: 'Not Returned and waiting: Ben K is alive.' });
});

it('Returned is refused in Battle Royale and in Wrap-up', () => {
  expect(markReturned(game({ round: round({ mode: 'Battle Royale' }) }), '2', AT)).toEqual({ refusal: 'Battle Royale has no Returned: an NPC stays dead unless revived.' });
  expect(markReturned(game({ round: round({ state: 'Wrap-up', wrapUpReason: 'time limit' }) }), '2', AT)).toEqual({ refusal: 'Not offered: the Round is Wrap-up.' });
  expect(markReturned(game(), '1', AT)).toEqual({ refusal: 'Not dead: Ana L is alive.' });
});
