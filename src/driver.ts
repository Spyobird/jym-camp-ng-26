import { dueTick, isDeathmatchOver, tickMayFire } from './engine/clock.ts';
import { rotationStep } from './engine/round.ts';
import { enterWrapUp } from './engine/wrapUp.ts';
import type { Round } from './engine/round.ts';
import type { Rounds } from './store/rounds.ts';

type ReadRound = () => Round | undefined | Promise<Round | undefined>;

// What the driver owes this Round now: Wrap-up by the time limit, the Rotation step numbered due, or nothing.
// The end check comes first, so no tick fires at endsAt, and a Round past endsAt at boot enters Wrap-up instead of a collapsed tick.
function dueAction(round: Round | undefined, now: number): 'wrap-up' | number | null {
  if (!round) return null;
  if (round.mode === 'Deathmatch' && round.state === 'In play' && isDeathmatchOver(round.endsAt, now)) return 'wrap-up';
  const due = dueTick(round, now);
  return due !== null && tickMayFire(round, due) ? due : null;
}

// One driver pass. Nothing about the clock lives in memory: the read Round is only a cheap pre-check; the command
// decides again on the Round read in its transaction, so a stale read never fires a Rotation off the stored grid.
export async function driverPass(readRound: ReadRound, rounds: Rounds, now: number, rng: () => number) {
  if (dueAction(await readRound(), now) === null) return;
  await rounds.runCommand((game) => {
    const action = dueAction(game.round, now);
    if (action === null) return { refusal: 'Nothing due.' };
    return action === 'wrap-up' ? enterWrapUp(game, 'time limit', now) : rotationStep(game, action, rng, false, now);
  });
}

// Runs a pass once at boot and every second after; a pass still running (slow Firestore) makes the next one skip.
// cachedRound: the listener cache's Round, so passes cost no Firestore read; it is empty at boot, so the boot pass
// reads Firestore. afterBoot runs once the boot pass is done (the Target re-send, ticket 39).
export function startDriver(cachedRound: () => Round | undefined, rounds: Rounds, afterBoot = () => {}) {
  let running = false;
  const pass = async (readRound: ReadRound) => {
    if (running) return;
    running = true;
    await driverPass(readRound, rounds, Date.now(), Math.random).catch((err) => console.error('Rotation driver pass failed:', err));
    running = false;
  };
  void pass(async () => (await rounds.current()).round).then(afterBoot);
  return setInterval(() => pass(cachedRound), 1000);
}
