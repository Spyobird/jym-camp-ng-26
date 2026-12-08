import { dueTick, tickMayFire } from './engine/clock.ts';
import { rotationStep } from './engine/round.ts';
import type { Round } from './engine/round.ts';
import type { Rounds } from './store/rounds.ts';

// One driver pass. Nothing about the clock lives in memory: each pass reads the stored Round and its grid.
export async function driverPass(currentRound: () => Promise<Round | undefined>, rounds: Rounds, now: number, rng: () => number) {
  const round = await currentRound();
  if (!round) return;
  // Ticket 30: the Deathmatch end check goes here, before the Rotation check.
  const due = dueTick(round, now);
  if (due !== null && tickMayFire(round, due)) await rounds.runCommand((game) => rotationStep(game, due, rng));
}

// Runs a pass once at boot and every second after; a pass still running (slow Firestore) makes the next one skip.
export function startDriver(currentRound: () => Promise<Round | undefined>, rounds: Rounds) {
  let running = false;
  const pass = async () => {
    if (running) return;
    running = true;
    await driverPass(currentRound, rounds, Date.now(), Math.random).catch((err) => console.error('Rotation driver pass failed:', err));
    running = false;
  };
  void pass();
  return setInterval(pass, 1000);
}
