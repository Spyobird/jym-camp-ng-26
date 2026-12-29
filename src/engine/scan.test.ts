import { expect, it } from 'vitest';
import { scan } from './scan.ts';
import type { Code, Game, Participant, Round } from './round.ts';

const MINT = Date.UTC(2026, 11, 8, 19, 10);
const alive: Participant = { state: 'alive', kills: 2, recentHitmen: [] };
const dead: Participant = { ...alive, state: 'dead' };
const round = (over: Partial<Round> = {}) => ({ mode: 'Deathmatch', state: 'In play', currentRotation: 4, ring: ['1', '2', '3', '4'], ...over }) as Round;
// Ring 1 -> 2 -> 3 -> 4: Ben's (2) code, minted for his Hitman Ana (1).
const code = (over: Partial<Code> = {}): Code => ({ token: 'T'.repeat(22), owner: '2', hitman: '1', round: 'r1', mintedAt: MINT, state: 'live', ...over });
const game = (over: Partial<Game> = {}): Game => ({
  config: { currentRoundId: 'r1' },
  round: round(),
  participants: { '1': alive, '2': alive, '3': alive, '4': alive },
  roster: [
    { id: '1', name: 'Ana L', chatId: 101, entryId: 'e1' },
    { id: '2', name: 'Ben K', chatId: 102, entryId: 'e2' },
    { id: '3', name: 'Cal M', chatId: 103, entryId: 'e3' },
    { id: '4', name: 'Dee M', chatId: 104, entryId: 'e4' },
  ],
  code: code(),
  ...over,
});
const TAP = MINT + 10_000;
const tap = (g: Game, scannerId = '1', tapAt = TAP, now = tapAt + 5000) => scan(g, { scannerId, scannerChatId: Number(scannerId) + 100, tapAt, now });

const msg = (playerId: string, text: string, extra = {}) => ({ playerId, roundId: 'r1', chatId: Number(playerId) + 100, text, ...extra });
const NOT_YOURS = (scanner: string) => ({
  refusal: 'Not your Target',
  messages: [
    msg(scanner, '❌ No Kill. Ben K is a non-target. Leave them be. If you pulled them before your new Target came, take them to HQ.'),
    msg('2', "❌ That scan didn't count. If your sash was pulled, report to HQ. If not, you're still alive, 47. Get back to business."),
  ],
});
// A dead owner hears nothing: only the scanner's line goes out.
const scannerOnly = <T extends { messages: unknown[] }>(refused: T) => ({ ...refused, messages: refused.messages.slice(0, 1) });
const ON_RECORD = { refusal: 'Already on the record', messages: [msg('1', '✅ That one is already on the record, 47.')] };
const EXPIRED = (scanner = '1') => ({
  refusal: 'Code expired or used',
  messages: [msg(scanner, '❌ That code is dead. Have your target show a fresh one.'), msg('2', '❌ Your code burned out. Tap Show my code again.', { showMyCode: true })],
});
const LATE = {
  refusal: 'Scan arrived late',
  messages: [msg('1', '❌ That scan reached me too late. Take Ben K to HQ to make it count.'), msg('2', '❌ A scan of your code came in too late. If your sash was pulled, report to HQ.')],
};
const STOPPED = (scanner = '1') => ({
  refusal: 'Safe period, Pause or Wrap-up',
  messages: [msg(scanner, '❌ CEASEFIRE. Stand down for the time being, 47.'), msg('2', "❌ That scan didn't count. If your sash was pulled before the stop, report to HQ.")],
});
const YOU_ARE_DEAD = {
  refusal: 'You are dead',
  messages: [
    msg('1', "❌ No Kill. You're down yourself. If you pulled first, take it up with HQ."),
    msg('2', "❌ That scan didn't count. If your sash was pulled, report to HQ."),
  ],
};
const paused = round({ state: 'Paused', pausedFrom: 'In play' });

it('accepts the mint-time Hitman: death message, Kill with count, then the inherited Target with its photo; code used, ring repaired', () => {
  expect(tap(game())).toEqual({
    roundId: 'r1',
    round: { ring: ['1', '3', '4'] },
    participants: { '2': { state: 'dead' }, '1': { kills: 3, targetSentRotation: 3 }, '3': { recentHitmen: [{ hitmanId: '1', rotation: 4 }] } },
    deaths: { [`2-${TAP}`]: { playerId: '2', pullerId: '1', source: 'scan', recordedAt: TAP, rotation: 4 } },
    code: code({ state: 'used' }),
    messages: [
      msg('2', "💀 You're down, 47.\nReport back to HQ now. Hands off every sash until you're back."),
      msg('1', "✅ Ben K is down. Well done, 47. That's 3."),
      msg('1', '🎯 New Target\nCal M', { targetRotation: 4, photoEntryId: 'e3' }),
    ],
  });
});

it('a ring of two: the scanner gets the Kill line only', () => {
  const outcome = tap(game({ round: round({ ring: ['1', '2'] }) }));
  expect(outcome).toMatchObject({ round: { ring: ['1'] }, messages: [{ playerId: '2' }, msg('1', "✅ Ben K is down. Well done, 47. That's 3.")] });
});

it("mint-time Hitman scanning after a Rotation gets the Kill line only; the owner's current Hitman gets the Inherited Target", () => {
  // After the Rotation: Cal (3) -> Ben (2) -> Dee (4) -> Ana (1).
  const outcome = tap(game({ round: round({ ring: ['3', '2', '4', '1'], currentRotation: 5 }) }));
  expect(outcome).toMatchObject({ round: { ring: ['3', '4', '1'] }, participants: { '1': { kills: 3 } }, code: { state: 'used' } });
  expect((outcome as { messages: unknown[] }).messages).toEqual([
    msg('2', "💀 You're down, 47.\nReport back to HQ now. Hands off every sash until you're back."),
    msg('3', '🎯 New Target. Your last one is already down.\nDee M', { targetRotation: 5, photoEntryId: 'e4' }),
    msg('1', "✅ Ben K is down. Well done, 47. That's 3."),
  ]);
});

it('refuses each check with both lines, recording nothing', () => {
  expect(tap(game(), '1', TAP, TAP + 30_001)).toEqual(LATE);
  expect(tap(game(), '1', TAP, TAP + 30_000)).toHaveProperty('code.state', 'used'); // exactly 30 s is in time
  expect(tap(game({ code: code({ state: 'used' }) }), '3')).toEqual(EXPIRED('3')); // used, and not this scanner's Kill
  expect(tap(game({ code: code({ state: 'cancelled' }) }))).toEqual(EXPIRED());
  expect(tap(game(), '1', MINT + 120_001)).toEqual(EXPIRED());
  expect(tap(game(), '1', MINT + 120_000)).toHaveProperty('code.state', 'used'); // a tap at exactly 2 minutes is in time
  expect(tap(game({ code: code({ round: 'r0' }) }))).toEqual(EXPIRED());
  expect(tap(game({ config: { currentRoundId: null }, round: undefined }))).toMatchObject({ refusal: 'Code expired or used', messages: [{}, {}] });
  for (const r of [paused, round({ state: 'Safe period' }), round({ state: 'Wrap-up', wrapUpReason: 'time limit' }), round({ state: 'Ended' })]) {
    expect(tap(game({ round: r }))).toEqual(STOPPED());
  }
  expect(tap(game(), '3')).toEqual(NOT_YOURS('3')); // a bystander
  expect(tap(game({ code: code({ hitman: '' }) }))).toEqual(NOT_YOURS('1')); // minted alone in the ring
  expect(tap(game({ participants: { '1': alive, '2': dead } }))).toEqual(scannerOnly(NOT_YOURS('1'))); // already dead
  expect(tap(game({ participants: { '1': alive, '2': { ...alive, state: 'removed' } } }))).toEqual(NOT_YOURS('1'));
  expect(tap(game({ participants: { '1': dead, '2': alive } }))).toEqual(YOU_ARE_DEAD);
  expect(tap(game({ participants: { '1': { ...alive, state: 'removed' }, '2': alive } }))).toEqual(NOT_YOURS('1')); // a removed Hitman
  expect(tap(game({ participants: { ...game().participants, '1': { ...alive, state: 'waiting' } } }))).toHaveProperty('code.state', 'used'); // a Waiting one still scores
});

it('checks in order: late before used, expired before the phase, phase before the Target, Target before a dead scanner', () => {
  expect(tap(game({ code: code({ state: 'used' }) }), '3', TAP, TAP + 60_000)).toMatchObject({ refusal: 'Scan arrived late' });
  expect(tap(game({ round: paused }), '1', MINT + 180_000)).toEqual(EXPIRED());
  expect(tap(game({ round: paused }), '3')).toEqual(STOPPED('3'));
  expect(tap(game({ participants: { '1': alive, '2': alive, '3': dead } }), '3')).toEqual(NOT_YOURS('3'));
});

it('an unknown token sends the scanner line only; own code sends both lines to one chat', () => {
  expect(tap(game({ code: undefined }), '9')).toEqual({ refusal: 'Code expired or used', messages: [msg('9', '❌ That code is dead. Have your target show a fresh one.')] });
  const own = tap(game(), '2') as { refusal: string; messages: { chatId: number }[] };
  expect(own).toEqual(NOT_YOURS('2'));
  expect(own.messages.map((m) => m.chatId)).toEqual([102, 102]);
});

it('a dead owner is sent nothing on any refused scan', () => {
  const participants = { ...game().participants, '2': dead };
  expect(tap(game({ participants }), '1', TAP, TAP + 60_000)).toEqual(scannerOnly(LATE));
  expect(tap(game({ participants, code: code({ state: 'cancelled' }) }))).toEqual(scannerOnly(EXPIRED()));
  expect(tap(game({ participants, round: paused }))).toEqual(scannerOnly(STOPPED()));
  expect(tap(game({ participants }), '3')).toEqual(scannerOnly(NOT_YOURS('3')));
});

it("a code minted before the owner's latest death is dead, once they are back in the ring too; one minted since is good", () => {
  const at = (recordedAt: number) => ({ [`2-${recordedAt}`]: { playerId: '2', pullerId: null, source: 'HQ' as const, recordedAt, rotation: 3 } });
  expect(tap(game({ deaths: at(MINT + 5000) }))).toEqual(EXPIRED());
  expect(tap(game({ deaths: { ...at(MINT + 5000), ...at(MINT - 600_000) } }))).toEqual(EXPIRED());
  expect(tap(game({ deaths: at(MINT - 600_000) }))).toHaveProperty('code.state', 'used');
  expect(tap(game({ deaths: at(MINT + 5000), participants: { ...game().participants, '2': dead } }))).toEqual(scannerOnly(EXPIRED()));
});

it("the Hitman's replay after a Kill is told it is on the record, before every other check, and nobody else is; a bystander's is refused", () => {
  const kill = tap(game()) as { code: Code; participants: Record<string, Partial<Participant>> };
  const after = game({ code: kill.code, participants: { ...game().participants, '2': dead }, round: round({ ring: ['1', '3', '4'] }) });
  expect(tap(after, '1', TAP + 2000)).toEqual(ON_RECORD);
  expect(tap(after, '1', TAP, TAP + 60_000)).toEqual(ON_RECORD); // late
  expect(tap({ ...after, round: paused }, '1', MINT + 180_000)).toEqual(ON_RECORD); // expired, and Paused
  expect(tap({ ...after, config: { currentRoundId: null }, round: undefined })).toMatchObject({ refusal: 'Already on the record' });
  expect(tap(after, '3', TAP + 2000)).toEqual(scannerOnly(EXPIRED('3')));
});

it('a Portal scanner and a Portal owner: the Kill is recorded as for Telegram players, both messages with chatId null', () => {
  const g = game({
    round: round({ ring: ['web-e1', 'web-e2'] }),
    participants: { 'web-e1': alive, 'web-e2': alive },
    roster: [
      { id: 'web-e1', name: 'Ana L', chatId: null, entryId: 'e1' },
      { id: 'web-e2', name: 'Ben K', chatId: null, entryId: 'e2' },
    ],
    code: code({ owner: 'web-e2', hitman: 'web-e1' }),
  });
  expect(scan(g, { scannerId: 'web-e1', scannerChatId: null, tapAt: TAP, now: TAP })).toMatchObject({
    round: { ring: ['web-e1'] },
    participants: { 'web-e2': { state: 'dead' }, 'web-e1': { kills: 3 } },
    deaths: { [`web-e2-${TAP}`]: { playerId: 'web-e2', pullerId: 'web-e1', source: 'scan' } },
    code: { state: 'used' },
    messages: [
      { playerId: 'web-e2', chatId: null, text: "💀 You're down, 47.\nReport back to HQ now. Hands off every sash until you're back." },
      { playerId: 'web-e1', chatId: null, text: "✅ Ben K is down. Well done, 47. That's 3." },
    ],
  });
});
