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

// Default, not in the spec: long enough for a Rotation's sends to be delivered and recorded by the instance that applied it.
const RESEND_CHECK_MS = 10_000;

// Runs a pass once at boot and every second after; a pass still running (slow Firestore) makes the next one skip.
// cachedRound: the listener cache's Round, so passes cost no Firestore read; it is empty at boot, so the boot pass
// reads Firestore. resend, the Target re-send, runs once the boot pass is done (ticket 39), and RESEND_CHECK_MS after the
// cache shows a new Rotation: the instance that applied it may have died before sending.
export function startDriver(cachedRound: () => Round | undefined, rounds: Rounds, resend: () => unknown = () => {}) {
  let running = false;
  let seen: string | undefined;
  const pass = async (readRound: ReadRound) => {
    if (running) return;
    running = true;
    await driverPass(readRound, rounds, Date.now(), Math.random).catch((err) => console.error('Rotation driver pass failed:', err));
    running = false;
  };
  void pass(async () => (await rounds.current()).round).then(resend);
  return setInterval(() => {
    const round = cachedRound();
    const rotation = round && `${round.startedAt}/${round.currentRotation}`;
    if (rotation && rotation !== seen) setTimeout(resend, RESEND_CHECK_MS);
    seen = rotation;
    void pass(cachedRound);
  }, 1000);
}
