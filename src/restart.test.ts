import { afterEach, expect, it, vi } from 'vitest';
import { Api } from 'grammy';
import { driverPass, startDriver } from './driver.ts';
import { createSendQueue } from './bot/sendQueue.ts';
import type { Outbound, TelegramMessage } from './bot/sendQueue.ts';
import { newTargetAlone } from './bot/messages.ts';
import { ROTATION_MS } from './engine/clock.ts';
import { targetOf } from './engine/ring.ts';
import type { Game, Round } from './engine/round.ts';
import type { Rounds } from './store/rounds.ts';

afterEach(() => vi.useRealTimers());

const NOW = Date.UTC(2026, 11, 8, 19, 0);
const ids = ['1', '2', '3', '4'];

// One stored Round (in memory, standing in for Firestore) and one Telegram, shared by every process booted on them.
function world() {
  const game: Game = {
    config: { currentRoundId: 'r' },
    round: { mode: 'Deathmatch', state: 'In play', anchorAt: NOW, anchorRotation: 0, currentRotation: 0, endsAt: NOW + 45 * 60_000, ring: ids } as Round,
    participants: Object.fromEntries(ids.map((id) => [id, { state: 'alive' as const, kills: 0, recentHitmen: [], targetSentRotation: 0 }])),
    roster: ids.map((id) => ({ id, name: `P${id}`, chatId: Number(id) })),
  };
  const telegram: { chat_id: number; text: string }[] = []; // messages Telegram accepted
  let toQueue = (_messages: Outbound[]) => {};
  const rounds: Rounds = {
    current: async () => game,
    runCommand: async (command) => {
      const outcome = command(game);
      if ('refusal' in outcome) return outcome;
      Object.assign(game.round!, outcome.round);
      for (const [id, p] of Object.entries(outcome.participants ?? {})) Object.assign(game.participants[id], p);
      toQueue(outcome.messages);
      return outcome;
    },
  };

  // A process: its own send queue. Telegram accepts `accepts` sends, then the process dies with the next one in flight.
  function boot(accepts = Infinity) {
    const api = new Api('123:test');
    api.config.use(async (_prev, _method, payload) => {
      if (accepts-- <= 0) return new Promise(() => {});
      telegram.push(payload as { chat_id: number; text: string });
      return { ok: true, result: {} } as never;
    });
    const recordTargetSent = async (m: Outbound) => (game.participants[m.playerId].targetSentRotation = m.targetRotation);
    const targetsHeld = async (m: Outbound) => game.round!.state !== 'In play' || game.round!.currentRotation > m.targetRotation!;
    const queue = createSendQueue(api, recordTargetSent, targetsHeld, rounds.current);
    toQueue = (messages) => queue.send(messages as TelegramMessage[]); // everyone here is on Telegram
    return { queue, pass: (now: number) => driverPass(async () => game.round, rounds, now, Math.random) };
  }

  // Each living player has exactly one message from `from` on, carrying their current Target.
  async function expectOneCurrentTargetEach(from: number) {
    const expected = game.round!.ring.map((id) => [Number(id), newTargetAlone(`P${targetOf(game.round!.ring, id)}`)]).sort();
    await vi.waitFor(() => expect(telegram.slice(from).map((m) => [m.chat_id, m.text]).sort()).toEqual(expected));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(telegram.slice(from)).toHaveLength(ids.length); // nobody twice
  }

  return { game, telegram, rounds, boot, expectOneCurrentTargetEach };
}

it('a process killed after some sends of a Rotation: after the restart each living player has exactly one Target message for it', async () => {
  const { game, telegram, boot, expectOneCurrentTargetEach } = world();
  const first = boot(2);
  await first.pass(NOW + ROTATION_MS);
  await vi.waitFor(() => expect(telegram).toHaveLength(2));

  const second = boot();
  await second.pass(NOW + ROTATION_MS + 30_000); // the boot run: nothing due
  await second.queue.resend();
  expect(game.round!.currentRotation).toBe(1);
  await expectOneCurrentTargetEach(0);
});

it('a restart after a missed Rotation: the collapsed step and the re-send together give each living player exactly one message', async () => {
  const { game, telegram, boot, expectOneCurrentTargetEach } = world();
  const first = boot(2);
  await first.pass(NOW + ROTATION_MS);
  await vi.waitFor(() => expect(telegram).toHaveLength(2));

  const second = boot();
  await second.pass(NOW + 3 * ROTATION_MS + 30_000); // the boot run collapses Rotations 2 and 3 into one step
  await second.queue.resend();
  expect(game.round!.currentRotation).toBe(3);
  await expectOneCurrentTargetEach(2);
});

it('a Rotation applied by another instance that then died: this one sends each player still without it their Target, nobody twice', async () => {
  vi.useFakeTimers({ now: NOW + ROTATION_MS - 60_000 });
  const { game, telegram, rounds, boot } = world();
  const survivor = boot();
  const timer = startDriver(() => game.round, rounds, survivor.queue.resend);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(telegram).toEqual([]);

  const dying = boot(2);
  await dying.pass(NOW + ROTATION_MS); // a clock a little ahead: it applies the Rotation, then dies after two sends
  await vi.advanceTimersByTimeAsync(5_000);
  expect(telegram).toHaveLength(2);
  await vi.advanceTimersByTimeAsync(20_000);
  const expected = ids.map((id) => [Number(id), newTargetAlone(`P${targetOf(game.round!.ring, id)}`)]);
  expect(telegram.map((m) => [m.chat_id, m.text]).sort()).toEqual(expected.sort());
  clearInterval(timer);
});
