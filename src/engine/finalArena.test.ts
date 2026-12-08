import { expect, it } from 'vitest';
import { codeRefusedArena, death, finalArena, resultBattleRoyale, resultCalledEarly, scanRefused } from '../bot/messages.ts';
import { boardView } from './board.ts';
import { dueTick } from './clock.ts';
import { showMyCode } from './code.ts';
import { changePuller, revive } from './corrections.ts';
import { arenaDeath } from './finalArena.ts';
import { enterDeath } from './hqEntry.ts';
import { pause } from './pause.ts';
import { rotationStep } from './round.ts';
import type { BattleRoyaleSettings, Game, Outcome, Participant, Round } from './round.ts';
import { scan } from './scan.ts';
import { confirmResult, enterWrapUp } from './wrapUp.ts';

const NOW = Date.UTC(2026, 11, 8, 21, 0);
const roster = ['Ana L', 'Ben K', 'Cal W', 'Dee M', 'Eve P'].map((name, i) => ({ id: String(i + 1), name, chatId: 101 + i }));
const names = Object.fromEntries(roster.map((r) => [r.id, r.name]));
const p = (state: Participant['state'], kills = 0): Participant => ({ state, kills, recentHitmen: [] });
const settings: BattleRoyaleSettings = { zones: [], arenaTriggerCount: 3, arenaName: 'Basketball Court' };
// Ana, Ben and Cal In ring; Dee an NPC (Ana's Kill); Eve revived in the Safe period, Waiting.
const game = (over: Partial<Round> = {}, participants: Record<string, Participant> = {}): Game => ({
  config: { currentRoundId: 'r1' },
  round: {
    mode: 'Battle Royale', settings, state: 'Final arena', startedAt: NOW, anchorAt: NOW, anchorRotation: 0, currentRotation: 5, ring: ['1', '2', '3'],
    scoreboardFrozen: true,
    ...over,
  } as Round,
  participants: { '1': p('alive', 1), '2': p('alive'), '3': p('alive'), '4': p('dead'), '5': p('waiting'), ...participants },
  roster,
  deaths: { d4: { playerId: '4', pullerId: '1', source: 'scan', recordedAt: NOW - 600_000, rotation: 2 } },
});
const ok = (o: Outcome | { refusal: string }) => {
  if ('refusal' in o) throw new Error(o.refusal);
  return o;
};
function apply(g: Game, o: Outcome): Game {
  const participants = { ...g.participants };
  for (const [id, w] of Object.entries(ok(o).participants ?? {})) participants[id] = { ...participants[id], ...w };
  const deaths = Object.fromEntries(Object.entries({ ...g.deaths, ...ok(o).deaths }).filter(([, d]) => d)) as Game['deaths'];
  return { ...g, round: { ...g.round!, ...ok(o).round } as Round, participants, deaths };
}
const texts = (o: Outcome) => ok(o).messages.map((m) => [m.playerId, m.text]);
const everyone = (text: string) => roster.map((r) => [r.id, text]);
const ARENA = finalArena('Basketball Court');

it('the tick after the Safe period starts the Final arena: everyone told, NPCs too, no Target, and no later tick fires', () => {
  expect(ARENA).toBe('⚠️ Final arena is live. No more Targets. Every survivor is fair game. The GM at the Basketball Court has the last word.');
  const safe = game({ state: 'Safe period', currentRotation: 4 });
  const tick = rotationStep(safe, 5, Math.random);
  const after = apply(safe, tick);
  expect(after.round).toMatchObject({ state: 'Final arena', currentRotation: 5 });
  expect(texts(tick)).toEqual(everyone(ARENA));
  expect(ok(tick).messages.some((m) => m.targetRotation !== undefined)).toBe(false);
  // Step 1 still ran: Eve, revived in the Safe period, joins as a survivor.
  expect(after.participants['5'].state).toBe('alive');
  expect(after.round!.ring).toContain('5');
  expect(dueTick(after.round!, NOW + 24 * 3600_000)).toBeNull();
  expect(rotationStep(after, 6, Math.random)).toEqual({ refusal: 'Rotation 6 is not due.' });
});

it('an arena death: source arena, no puller, no Kill, the player an NPC with the death message; Kill counts unchanged', () => {
  const g = game();
  const down = arenaDeath(g, '2', NOW);
  const after = apply(g, down as Outcome);
  expect(Object.values(ok(down).deaths!)).toEqual([{ playerId: '2', pullerId: null, source: 'arena', recordedAt: NOW, rotation: 5 }]);
  expect(after.participants['2'].state).toBe('dead');
  expect(texts(down as Outcome)).toEqual([['2', death('Battle Royale')]]);
  expect(Object.values(after.participants).map((x) => x.kills)).toEqual(Object.values(g.participants).map((x) => x.kills));
  // A Waiting survivor is tapped down too; an NPC or a player Not in this Round is not.
  expect(apply(g, arenaDeath(g, '5', NOW) as Outcome).participants['5'].state).toBe('dead');
  expect(arenaDeath(g, '6', NOW)).toEqual({ refusal: 'Not in this Round.' });
});

it('a second arena death on the same player is refused with the first record', () => {
  const after = apply(game(), arenaDeath(game(), '2', NOW) as Outcome);
  expect(arenaDeath(after, '2', NOW + 5_000)).toEqual({
    refusal: 'Already dead',
    existing: { playerId: '2', pullerId: null, source: 'arena', recordedAt: NOW, rotation: 5 },
  });
});

it('the living count reaching one in the Final arena leaves the phase at Final arena', () => {
  let g = game({}, { '5': p('dead') });
  g = apply(g, arenaDeath(g, '2', NOW) as Outcome);
  g = apply(g, arenaDeath(g, '3', NOW) as Outcome);
  expect(g.round!.state).toBe('Final arena');
});

it('availability in the Final arena: Pause and HQ entry refused; End Round now, Revive, Arena death and Confirm result offered; no Change puller on an arena death', () => {
  const g = game();
  expect(pause(g, NOW)).toEqual({ refusal: 'Not offered: the Round is Final arena.' });
  expect(enterDeath(g, { playerId: '2', pullerId: null, at: NOW })).toEqual({ refusal: 'Not offered: the Round is Final arena.' });
  expect(apply(g, enterWrapUp(g, 'end Round now', NOW)).round).toMatchObject({ state: 'Wrap-up', wrapUpReason: 'end Round now' });
  expect(apply(g, revive(g, '4')).participants['4'].state).toBe('waiting');
  expect('refusal' in arenaDeath(g, '2', NOW)).toBe(false);
  expect('refusal' in confirmResult(game({}, { '2': p('dead'), '3': p('dead'), '5': p('dead') }))).toBe(false);
  const after = apply(g, arenaDeath(g, '2', NOW) as Outcome);
  expect(changePuller(after, { deathId: `2-${NOW}`, pullerId: '1' })).toEqual({ refusal: 'An arena death carries no Kill.' });
  expect('refusal' in changePuller(after, { deathId: 'd4', pullerId: '3' })).toBe(false);
});

it('Confirm result in the Final arena: the one living player wins; refused until exactly one is living; no winner only when nobody can be revived', () => {
  const won = game({}, { '2': p('dead'), '3': p('dead'), '5': p('dead') });
  const result = confirmResult(won);
  expect(apply(won, result).round).toMatchObject({ state: 'Ended', result: { winnerId: '1' } });
  expect(ok(result).config).toEqual({ currentRoundId: null, lastRoundId: 'r1' });
  expect(texts(result)).toEqual(everyone(resultBattleRoyale('Ana L')));
  // A stale wrapUpReason from a reopened Wrap-up is not trusted.
  expect(apply(won, confirmResult(game({ wrapUpReason: 'end Round now' } as Partial<Round>, won.participants))).round).toMatchObject({ result: { winnerId: '1' } });

  expect(confirmResult(game())).toEqual({ refusal: '4 players are living: record arena deaths until one is left.' });
  const nobody = game({}, { '1': p('dead', 1), '2': p('dead'), '3': p('dead'), '5': p('dead') });
  expect(confirmResult(nobody)).toEqual({ refusal: 'Nobody is living: Revive the last one standing before you confirm.' });

  // Nobody living and nobody dead left to revive (everyone removed): the Round ends with no winner.
  const gone = { ...nobody, participants: Object.fromEntries(Object.keys(nobody.participants).map((id) => [id, p('removed')])) };
  const empty = confirmResult(gone);
  expect(apply(gone, empty).round).toMatchObject({ state: 'Ended', result: { winnerId: null } });
  expect(texts(empty)).toEqual(everyone(resultCalledEarly()));
  // The same rule in a last-alive Wrap-up.
  expect(apply(gone, confirmResult({ ...gone, round: { ...gone.round!, state: 'Wrap-up', wrapUpReason: 'last alive' } })).round).toMatchObject({ result: { winnerId: null } });
});

it('a scan and a Show my code tap in the Final arena get the arena lines', () => {
  const g = { ...game(), code: { token: 't', owner: '2', hitman: '1', round: 'r1', mintedAt: NOW, state: 'live' as const } };
  const refused = scan(g, { scannerId: '1', scannerChatId: 101, tapAt: NOW + 1_000, now: NOW + 2_000 });
  expect(refused).toMatchObject({ refusal: 'Final arena' });
  expect(texts({ roundId: 'r1', messages: refused.messages! })).toEqual([
    ['1', '❌ No Kill. Targets are over. The arena GM has the last word.'],
    ['2', "❌ That scan didn't count. The arena GM has the last word."],
  ]);
  expect(scanRefused['Final arena']()).toHaveLength(2);
  expect(showMyCode(game(), '1', 't', NOW, 'bot')).toEqual({ refusal: '🕶 No codes in the arena. The GM there has the last word.' });
  expect(codeRefusedArena()).toBe('🕶 No codes in the arena. The GM there has the last word.');
});

it('the TV board in the Final arena: the arena announcement, the clock stopped, the survivor count and no names, Top Kills final', () => {
  const view = boardView({ round: game().round, participants: game().participants, deaths: game().deaths, names }, NOW);
  expect(view).toMatchObject({ announcement: 'Final arena: Basketball Court, no Targets', timerEndsAt: null, caption: 'clock stopped', countAlive: '4 of 5 alive', final: true });
  // Ana is named only beside her Kill count; the other survivors are never named.
  expect(JSON.stringify(view)).not.toMatch(/Ben K|Cal W|Eve P/);
});
