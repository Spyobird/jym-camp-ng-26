import { expect, it } from 'vitest';
import { joinRound, removePlayer } from './roster.ts';
import { rotationStep } from './round.ts';
import type { Game, Participant, Round } from './round.ts';

const NOW = Date.UTC(2026, 11, 8, 20, 0);
const alive = (kills = 0): Participant => ({ state: 'alive', kills, recentHitmen: [] });
const round = (over: Partial<Round> = {}) => ({ mode: 'Deathmatch', state: 'In play', currentRotation: 4, ring: ['1', '2', '3', '4'], ...over }) as Round;
const game = (over: Partial<Game> = {}): Game => ({
  config: { currentRoundId: 'r1' },
  round: round(),
  participants: { '1': alive(), '2': alive(3), '3': alive(), '4': alive() },
  roster: [
    { id: '1', name: 'Ana L', chatId: 101, entryId: 'e1' },
    { id: '2', name: 'Ben K', chatId: 102, entryId: 'e2' },
    { id: '3', name: 'Cal M', chatId: 103, entryId: 'e3' },
    { id: '4', name: 'Dee M', chatId: 104, entryId: 'e4' },
  ],
  ...over,
});
const JOINED = "🕶 Welcome to the ICA, Ana L.\nSit tight until the Round starts. If someone pulls your sash, tap Show my code and let them scan it. Keep our honour sacred.";
const LATE_DM = "🕶 You're on the books, Ana L. A Round is already running. Your first Target will be given at the next Rotation.";
const LATE_CLOSED = "🕶 You're on the books, Ana L, but this Round is closed to new agents. You'll begin in the next one.";
const REMOVED = "🕶 47, the ICA has pulled your file. If that's a mistake, send /start and give me your name again.";
const ASK_AGAIN = "🕶 Apologies 47, the ICA can't match you to your file. Give me your name again, the way you signed up.";
const removedMessage = (id: string, chatId: number) => ({ playerId: id, roundId: 'r1', chatId, text: REMOVED });
const released = (id: string) => ({ players: { [id]: { onRoster: false, entryId: null } }, namelist: { [`e${id}`]: { claimedBy: null, portalKey: null } } });

it('a name accepted in each Round state gives the right participant and message', () => {
  const waiting = { state: 'waiting', kills: 0, recentHitmen: [], returnedAt: null };
  const cases: [Round | undefined, { reply: string; participant?: Participant }][] = [
    [undefined, { reply: JOINED }],
    [round({ state: 'Ended' }), { reply: JOINED }],
    [round(), { reply: LATE_DM, participant: waiting as Participant }],
    [round({ state: 'Paused', pausedFrom: 'In play' }), { reply: LATE_DM, participant: waiting as Participant }],
    [round({ state: 'Wrap-up', wrapUpReason: 'time limit' }), { reply: LATE_CLOSED }],
    [round({ mode: 'Battle Royale' }), { reply: LATE_CLOSED }],
    [round({ mode: 'Battle Royale', state: 'Wrap-up', wrapUpReason: 'last alive' }), { reply: LATE_CLOSED }],
  ];
  for (const [r, expected] of cases) expect(joinRound(r, undefined, 'Ana L')).toEqual(expected);
});

it('a removed player rejoining mid-Deathmatch is waiting (not Returned) with their earlier Kills; in Battle Royale they stay removed', () => {
  const removed: Participant = { state: 'removed', kills: 2, recentHitmen: [], returnedAt: 1000 }; // removed while Returned
  expect(joinRound(round(), removed, 'Ana L').participant).toEqual({ state: 'waiting', kills: 2, recentHitmen: [], returnedAt: null });
  expect(joinRound(round({ mode: 'Battle Royale' }), removed, 'Ana L').participant).toBeUndefined();
});

it('a Deathmatch late joiner is in the ring after the next tick and gets a Target in that Rotation\'s message', () => {
  const g = game({ roster: [...game().roster, { id: '5', name: 'Eve P', chatId: 105 }] });
  g.participants['5'] = joinRound(g.round, undefined, 'Eve P').participant!;
  const outcome = rotationStep(g, 5, Math.random);
  if ('refusal' in outcome) throw new Error(outcome.refusal);
  expect(outcome.round!.ring).toContain('5');
  expect(outcome.participants!['5']).toMatchObject({ state: 'alive' });
  expect(outcome.messages.find((m) => m.playerId === '5')).toMatchObject({ chatId: 105, text: expect.stringMatching(/^🎯 47, here is your new target:\n/), targetRotation: 5 });
});

it('Remove and Ask again of an In-ring player in a ring of 4 release the claim; the Hitman inherits at once; no death, no Kill', () => {
  // Ring 1 -> 2 -> 3 -> 4: Ben (2) is removed; Ana (1) inherits Cal (3).
  const inherited = { playerId: '1', roundId: 'r1', chatId: 101, text: '🎯 New Target. Your last one is already down.\nCal M', targetRotation: 4, photoEntryId: 'e3' };
  const removed = {
    roundId: 'r1',
    round: { ring: ['1', '3', '4'] },
    ...released('2'),
    participants: { '1': { targetSentRotation: 3 }, '2': { state: 'removed' }, '3': { recentHitmen: [{ hitmanId: '1', rotation: 4 }] } },
    messages: [removedMessage('2', 102), inherited],
  };
  expect(removePlayer(game(), '2', NOW)).toEqual(removed);
  expect(removePlayer(game(), '2', NOW, true)).toEqual({ ...removed, messages: [{ ...removedMessage('2', 102), text: ASK_AGAIN }, inherited] });
});

it('Remove in a ring of 2 leaves the other player with no Target', () => {
  const outcome = removePlayer(game({ round: round({ ring: ['1', '2'] }) }), '2', NOW);
  expect(outcome).toMatchObject({ round: { ring: ['1'] }, participants: { '2': { state: 'removed' } }, messages: [removedMessage('2', 102)] });
  expect(Object.keys((outcome as { participants: object }).participants)).toEqual(['2']);
});

it('Remove while Paused repairs the ring and sends no Target', () => {
  const outcome = removePlayer(game({ round: round({ state: 'Paused', pausedFrom: 'In play' }) }), '2', NOW);
  expect(outcome).toMatchObject({ round: { ring: ['1', '3', '4'] }, participants: { '3': { recentHitmen: [{ hitmanId: '1', rotation: 4 }] } }, messages: [removedMessage('2', 102)] });
});

it('Remove of a Waiting, a Dead or a Not in this Round player changes no ring and sends only the Removed message', () => {
  const g = game({
    round: round({ ring: ['1', '3'] }),
    participants: { '1': alive(), '2': { ...alive(3), state: 'waiting' }, '3': alive(), '4': { ...alive(1), state: 'dead' } },
    roster: [...game().roster, { id: '5', name: 'Eve P', chatId: 105 }],
    deaths: { d: { playerId: '4', pullerId: '2', source: 'scan', recordedAt: 1, rotation: 2 } },
  });
  for (const [id, chatId] of [['2', 102], ['4', 104], ['5', 105]] as const) {
    const outcome = removePlayer(g, id, NOW);
    expect(outcome).toEqual({
      roundId: 'r1',
      ...(id === '5' ? { players: { '5': { onRoster: false, entryId: null } }, namelist: {} } : released(id)), // Eve has no entry in this fixture
      participants: id === '5' ? {} : { [id]: { state: 'removed' } }, // Kills are not written: they stay counted
      messages: [removedMessage(id, chatId)],
    });
  }
});

it('Remove with no Round takes the player off the Roster; a second press is refused', () => {
  const g = game({ config: { currentRoundId: null }, round: undefined, participants: {} });
  expect(removePlayer(g, '2', NOW)).toEqual({ roundId: '', ...released('2'), participants: {}, messages: [{ ...removedMessage('2', 102), roundId: '' }] });
  expect(removePlayer({ ...g, roster: g.roster.filter((p) => p.id !== '2') }, '2', NOW)).toEqual({ refusal: 'Not on the Roster.' });
});

it('Remove and Ask again send a Portal player nothing; their Telegram Hitman still inherits, and the writes are the same', () => {
  const portal = game({ roster: game().roster.map((p) => (p.id === '2' ? { ...p, chatId: null } : p)) });
  for (const asked of [false, true]) {
    const telegram = removePlayer(game(), '2', NOW, asked);
    if ('refusal' in telegram) throw new Error(telegram.refusal);
    expect(telegram.namelist).toEqual({ e2: { claimedBy: null, portalKey: null } });
    const inherited = { playerId: '1', roundId: 'r1', chatId: 101, text: '🎯 New Target. Your last one is already down.\nCal M', targetRotation: 4, photoEntryId: 'e3' };
    expect(removePlayer(portal, '2', NOW, asked)).toEqual({ ...telegram, messages: [inherited] });
  }
});
