import { expect, it } from 'vitest';
import { broadcast } from './broadcast.ts';
import type { Game, Participant, Round } from './round.ts';

const p = (state: Participant['state']): Participant => ({ state, kills: 0, recentHitmen: [] });
const roster = [
  { id: '1', name: 'Ana L', chatId: 101 },
  { id: '2', name: 'Ben K', chatId: 102 },
  { id: '3', name: 'Cal M', chatId: 103 },
  { id: '4', name: 'Dee M', chatId: 104 },
];
// 1 alive, 2 dead (an NPC), 3 not in the Round; 4 is not on the Roster any more (removed), so it is not in game.roster.
const game = (over: Partial<Game> = {}): Game => ({
  config: { currentRoundId: 'r1' },
  round: { mode: 'Deathmatch', state: 'In play', currentRotation: 2, ring: ['1'] } as Round,
  participants: { '1': p('alive'), '2': p('dead'), '4': p('removed') },
  roster: roster.slice(0, 3),
  ...over,
});
const sent = (roundId: string, text: string) => roster.slice(0, 3).map((r) => ({ playerId: r.id, roundId, chatId: r.chatId, text }));

it('a Broadcast goes to everyone on the Roster, dead and not in the Round included, and to nobody removed; with no Round too', () => {
  expect(broadcast(game(), 'Side job at the lake.')).toEqual({ roundId: 'r1', messages: sent('r1', '📣 Word from HQ, 47:\nSide job at the lake.') });
  expect(broadcast(game({ config: { currentRoundId: null }, round: undefined, participants: {} }), 'Hi')).toEqual({
    roundId: '',
    messages: sent('', '📣 Word from HQ, 47:\nHi'),
  });
});

it('the text follows the first line exactly as typed, Markdown and HTML characters included', () => {
  const text = '  *bold* _x_ <b>y</b> & `z`\nline 2  ';
  expect(broadcast(game(), text)).toMatchObject({ messages: [{ text: `📣 Word from HQ, 47:\n${text}` }, {}, {}] });
});

it('empty, spaces-only and over-4000-character text is refused with nothing queued; 4000 is allowed', () => {
  expect(broadcast(game(), '')).toEqual({ refusal: 'Type a message first.' });
  expect(broadcast(game(), ' \n\t ')).toEqual({ refusal: 'Type a message first.' });
  expect(broadcast(game(), 'x'.repeat(4001))).toEqual({ refusal: 'The message is over 4000 characters.' });
  expect(broadcast(game(), 'x'.repeat(4000))).toMatchObject({ messages: expect.any(Array) });
});
