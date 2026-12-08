import { dueTick, isDeathmatchOver, tickMayFire } from './engine/clock.ts';
import { rotationStep } from './engine/round.ts';
import { enterWrapUp } from './engine/wrapUp.ts';
import type { Round } from './engine/round.ts';
import type { Rounds } from './store/rounds.ts';

// One driver pass. Nothing about the clock lives in memory: each pass reads the stored Round and its grid.
export async function driverPass(currentRound: () => Promise<Round | undefined>, rounds: Rounds, now: number, rng: () => number) {
  const round = await currentRound();
  if (!round) return;
  // The end check comes first, so no tick fires at endsAt, and a Round past endsAt at boot enters Wrap-up instead of a collapsed tick.
  if (round.mode === 'Deathmatch' && round.state === 'In play' && isDeathmatchOver(round.endsAt, now)) {
    await rounds.runCommand((game) => enterWrapUp(game, 'time limit', now));
    return;
  }
  const due = dueTick(round, now);
  if (due !== null && tickMayFire(round, due)) await rounds.runCommand((game) => rotationStep(game, due, rng));
}

// Runs a pass once at boot and every second after; a pass still running (slow Firestore) makes the next one skip.
// afterBoot runs once the boot pass is done (the Target re-send, ticket 39).
export function startDriver(currentRound: () => Promise<Round | undefined>, rounds: Rounds, afterBoot = () => {}) {
  let running = false;
  const pass = async () => {
    if (running) return;
    running = true;
    await driverPass(currentRound, rounds, Date.now(), Math.random).catch((err) => console.error('Rotation driver pass failed:', err));
    running = false;
  };
  void pass().then(afterBoot);
  return setInterval(pass, 1000);
}
