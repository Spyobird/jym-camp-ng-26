import { expect, it } from 'vitest';
import { codeRefusedArena } from '../bot/messages.ts';
import { showMyCode } from './code.ts';
import type { Game, Participant, Round } from './round.ts';

const NOW = Date.UTC(2026, 11, 8, 19, 10);
const alive: Participant = { state: 'alive', kills: 0, recentHitmen: [] };
const round = (over: Partial<Round> = {}) => ({ mode: 'Deathmatch', state: 'In play', ring: ['1', '2', '3'], ...over }) as Round;
const game = (over: Partial<Game> = {}): Game => ({
  config: { currentRoundId: 'r1' },
  round: round(),
  participants: { '1': alive, '2': alive, '3': alive },
  roster: [
    { id: '1', name: 'Ana L', chatId: 101 },
    { id: '2', name: 'Ben K', chatId: 102 },
    { id: '3', name: 'Cy D', chatId: 103 },
  ],
  ...over,
});
const tap = (g: Game, id = '2') => showMyCode(g, id, 'T'.repeat(22), NOW, 'night_game_bot');
const refusal = (text: string) => ({ refusal: text });

const NO_KILL = '🕶 Nobody is fair game right now. If your sash was pulled before the stop, report to HQ.';
const DOWN = "💀 You're already down. Nothing to show.";

it('refuses each state with its line, in order; not joined and awaiting a name get no reply', () => {
  expect(tap(game(), '9')).toEqual(refusal(''));
  const awaiting = game();
  awaiting.roster[1].awaitingName = true;
  expect(tap(awaiting)).toEqual(refusal(''));
  expect(tap(game({ round: undefined, config: {} }))).toEqual(refusal("🕶 No Round is running. You're on the books as Ben K."));
  expect(tap(game({ round: round({ state: 'Ended' }) }))).toEqual(refusal("🕶 No Round is running. You're on the books as Ben K."));
  const dead = { ...alive, state: 'dead' } as const;
  expect(tap(game({ round: round({ ring: ['1', '3'] }), participants: { '2': dead } }))).toEqual(refusal(DOWN));
  expect(tap(game({ round: round({ mode: 'Battle Royale', ring: ['1', '3'] }), participants: { '2': dead } }))).toEqual(refusal(DOWN)); // NPC
  expect(tap(game({ round: round({ state: 'Paused', pausedFrom: 'In play', ring: ['1', '3'] }), participants: { '2': dead } }))).toEqual(refusal(DOWN));
  expect(tap(game({ round: round({ state: 'Paused', pausedFrom: 'In play' }) }))).toEqual(refusal(NO_KILL));
  expect(tap(game({ round: round({ mode: 'Battle Royale', state: 'Safe period' }) }))).toEqual(refusal(NO_KILL));
  expect(tap(game({ round: round({ state: 'Wrap-up', wrapUpReason: 'time limit' }) }))).toEqual(refusal(NO_KILL));
  expect(tap(game({ round: round({ mode: 'Battle Royale', state: 'Final arena' }) }))).toEqual(refusal(codeRefusedArena()));
  expect(tap(game({ round: round({ ring: ['1', '3'] }), participants: { '2': { ...alive, state: 'waiting' } } }))).toEqual(
    refusal("🕶 You're not in play yet. Your Target arrives at the next Rotation."),
  );
  expect(tap(game({ round: round({ ring: ['1', '3'] }), participants: {} }))).toEqual(refusal("🕶 You're in from the next Round. Nothing to show yet."));
});

it('In ring in Playing: mints a live code for the mint-time Hitman and sends its deep link as a QR with the caption', () => {
  expect(tap(game())).toEqual({
    roundId: 'r1',
    code: { token: 'T'.repeat(22), owner: '2', hitman: '1', round: 'r1', mintedAt: NOW, state: 'live' },
    messages: [
      {
        playerId: '2',
        roundId: 'r1',
        chatId: 102,
        text: "💀 Ben K\nHold this up for your Hitman's camera. It burns in 2 minutes.",
        qr: `https://t.me/night_game_bot?start=${'T'.repeat(22)}`,
      },
    ],
  });
});

it('a player alone in the ring gets a code with no Hitman', () => {
  const outcome = tap(game({ round: round({ ring: ['2'] }) }));
  expect('code' in outcome && outcome.code?.hitman).toBe('');
});
