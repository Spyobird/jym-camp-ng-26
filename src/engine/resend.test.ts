import { expect, it } from 'vitest';
import { newTargetAlone } from '../bot/messages.ts';
import { resendTargets } from './resend.ts';
import type { Game, Round } from './round.ts';

const game = (round: Partial<Round>): Game => ({
  config: { currentRoundId: 'r' },
  round: { mode: 'Deathmatch', state: 'In play', currentRotation: 3, ring: ['1', '2', '3', '4'], ...round } as Round,
  participants: {
    '1': { state: 'alive', kills: 0, recentHitmen: [], targetSentRotation: 3 },
    '2': { state: 'alive', kills: 0, recentHitmen: [], targetSentRotation: 2 },
    '3': { state: 'alive', kills: 0, recentHitmen: [] },
    '4': { state: 'alive', kills: 0, recentHitmen: [], targetSentRotation: 2 },
    '5': { state: 'waiting', kills: 0, recentHitmen: [] },
  },
  roster: ['1', '2', '3', '4', '5'].map((id) => ({ id, name: `P${id}`, chatId: Number(id), entryId: `e${id}` })),
});

it('picks exactly the ring players with a Target, targetSentRotation below currentRotation and nothing queued; each with the Target\'s photo', () => {
  expect(resendTargets(game({}), (id) => id === '3')).toEqual([
    { playerId: '2', roundId: 'r', chatId: 2, text: '🎯 47, here is your new target:\nP3', targetRotation: 3, photoEntryId: 'e3' },
    { playerId: '4', roundId: 'r', chatId: 4, text: newTargetAlone('P1'), targetRotation: 3, photoEntryId: 'e1' },
  ]);
});

it('picks nobody in a phase without Targets, or in a ring of one', () => {
  for (const state of ['Paused', 'Safe period', 'Final arena', 'Wrap-up', 'Ended'] as const) {
    expect(resendTargets(game({ state } as Partial<Round>), () => false)).toEqual([]);
  }
  expect(resendTargets(game({ ring: ['2'] }), () => false)).toEqual([]);
});

it('never picks a Portal player, who is told by no Telegram delivery; the Telegram players owed a Target still are', () => {
  const g = game({});
  g.roster[1].chatId = null; // P2, owed one
  expect(resendTargets(g, () => false).map((m) => m.playerId)).toEqual(['3', '4']);
});
