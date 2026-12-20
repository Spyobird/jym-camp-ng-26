import { expect, it } from 'vitest';
import { pause, resume } from './pause.ts';
import { countdownEnd, dueTick, ROTATION_MS } from './clock.ts';
import { targetOf } from './ring.ts';
import type { Game, Outcome, Participant, Round } from './round.ts';
import type { Rounds } from '../store/rounds.ts';
import { driverPass } from '../driver.ts';
import { backOn, paused } from '../bot/messages.ts';

const NOW = Date.UTC(2026, 11, 8, 19, 0);
const S = NOW + 12 * 60_000; // paused during Rotation 2
const R = S + 17 * 60_000 + 30_000; // resumed across three Rotation boundaries
const roster = ['Ana L', 'Ben K', 'Cal W', 'Dee M', 'Eve P'].map((name, i) => ({ id: String(i + 1), name, chatId: 100 + i, entryId: `e${i + 1}` }));
const p = (state: Participant['state']): Participant => ({ state, kills: 0, recentHitmen: [] });
const game = (): Game => ({
  config: { currentRoundId: 'r' },
  round: { mode: 'Deathmatch', state: 'In play', settings: { timeLimitMinutes: 45 }, startedAt: NOW, endsAt: NOW + 45 * 60_000, anchorAt: NOW, anchorRotation: 0, currentRotation: 2, ring: ['1', '2', '3'] } as Round,
  participants: { '1': p('alive'), '2': p('alive'), '3': p('alive'), '4': p('dead'), '5': p('waiting') },
  roster,
});

// In-memory stand-in for runCommand: commands see the committed Game, outcomes merge into it.
function memoryStore(g: Game) {
  const sent: Outcome[] = [];
  const rounds: Rounds = {
    current: async () => g,
    runCommand: async (command) => {
      const outcome = command(g);
      if (!('refusal' in outcome)) {
        Object.assign(g.round!, outcome.round);
        for (const [id, part] of Object.entries(outcome.participants ?? {})) Object.assign(g.participants[id], part);
      }
      sent.push(outcome);
      return outcome;
    },
  };
  return { rounds, sent, pass: (now: number) => driverPass(async () => g.round, rounds, now, Math.random) };
}

it('Pause stores pausedAt and the interrupted phase and tells every Roster player, the dead included', () => {
  const outcome = pause(game(), S);
  expect(outcome).toMatchObject({ roundId: 'r', round: { state: 'Paused', pausedFrom: 'In play', pausedAt: S } });
  if ('refusal' in outcome) return;
  expect(outcome.messages.map((m) => [m.playerId, m.text])).toEqual(roster.map((r) => [r.id, paused()]));
  expect(outcome.messages.some((m) => m.targetRotation !== undefined)).toBe(false);
});

it('the driver fires no tick while Paused across several Rotation boundaries; Resume re-anchors, shifts endsAt by R - S and fires n + 1 at once', async () => {
  const g = game();
  const store = memoryStore(g);
  await store.rounds.runCommand((g) => pause(g, S));
  for (let t = S; t < R; t += 60_000) await store.pass(t);
  expect(store.sent).toHaveLength(1); // the Pause only
  expect(g.round!.currentRotation).toBe(2);

  await store.rounds.runCommand((g) => resume(g, R, Math.random));
  expect(g.round).toMatchObject({ state: 'In play', anchorAt: R, anchorRotation: 3, currentRotation: 3, pausedAt: null, endsAt: NOW + 45 * 60_000 + (R - S) });
  expect(countdownEnd(g.round!)).toBe(R + ROTATION_MS);
  expect(dueTick(g.round!, R + ROTATION_MS - 1)).toBeNull();
  await store.pass(R + ROTATION_MS);
  expect(g.round!.currentRotation).toBe(4);
});

it('on Resume a Waiting player joins the ring and gets the Resume line with a Target; dead players get the Resume line only', () => {
  const g = game();
  Object.assign(g.round!, { state: 'Paused', pausedFrom: 'In play', pausedAt: S });
  const outcome = resume(g, R, Math.random);
  if ('refusal' in outcome) throw new Error(outcome.refusal);
  const ring = outcome.round!.ring!;
  expect([...ring].sort()).toEqual(['1', '2', '3', '5']);
  expect(outcome.participants!['5']).toMatchObject({ state: 'alive' });
  const name = (id: string) => roster.find((r) => r.id === id)!.name;
  const text = (id: string) => outcome.messages.filter((m) => m.playerId === id).map((m) => m.text);
  for (const id of ring) expect(text(id)).toEqual([`▶️ We are live again, 47.\n🎯 New Target\n${name(targetOf(ring, id)!)}`]);
  for (const id of ring) expect(outcome.messages.find((m) => m.playerId === id)?.photoEntryId).toBe(`e${targetOf(ring, id)}`);
  expect(outcome.messages.find((m) => m.playerId === '4')?.photoEntryId).toBeUndefined();
  expect(outcome.messages.filter((m) => m.playerId === '5')[0].targetRotation).toBe(3);
  expect(text('4')).toEqual([backOn()]);
  expect(outcome.messages).toHaveLength(5);
});

it('Pause is refused once the Deathmatch time limit is up, before the driver enters Wrap-up', () => {
  const endsAt = game().round!.endsAt!;
  expect(pause(game(), endsAt)).toEqual({ refusal: 'The time limit is up: Wrap-up is about to start.' });
  expect(pause(game(), endsAt - 1)).not.toHaveProperty('refusal');
});

it('a second Pause or a second Resume is refused as stale with the current state', async () => {
  const store = memoryStore(game());
  await store.rounds.runCommand((g) => pause(g, S));
  expect(await store.rounds.runCommand((g) => pause(g, S + 1))).toEqual({ refusal: 'Not offered: the Round is Paused.' });
  await store.rounds.runCommand((g) => resume(g, R, Math.random));
  expect(await store.rounds.runCommand((g) => resume(g, R + 1, Math.random))).toEqual({ refusal: 'Not offered: the Round is In play.' });
});
