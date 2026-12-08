import { zoneClosure, zoneWarning } from '../bot/messages.ts';
import type { Outbound } from '../bot/sendQueue.ts';
import { availableControls } from './controls.ts';
import type { Control } from './controls.ts';
import { panelState } from './phase.ts';
import type { Game, Outcome, ZoneState } from './round.ts';

// The Zone events of the Rotation step numbered r (spec, Battle Royale rules: Zones): every open Zone closing on r closes and
// every open Zone closing on r + 1 is warned. A collapsed step after an outage also closes the Zones it skipped, in the same
// line (spec Open questions, engine 2, default). lines: the closure line before the warning line (bot 15, default).
export function zoneStep(zones: ZoneState[], r: number) {
  const next = zones.map((z) =>
    z.closed !== null ? z : z.closesOnRotation <= r ? { ...z, closed: r } : z.closesOnRotation === r + 1 ? { ...z, warned: r } : z,
  );
  const names = (keep: (z: ZoneState) => boolean) => next.filter(keep).map((z) => z.name);
  const closing = names((z) => z.closed === r);
  const warning = names((z) => z.closed === null && z.warned === r);
  const lines = [...(closing.length ? [zoneClosure(closing, names((z) => z.closed === null))] : []), ...(warning.length ? [zoneWarning(warning)] : [])];
  return { zones: next, lines };
}

// One message per player: the Zone lines above each Target message, and alone to everyone else on the Roster, NPCs and
// Not in this Round players included. A held Target message still delivers its Zone lines.
export function withZoneLines(messages: Outbound[], lines: string[], game: Game, roundId: string): Outbound[] {
  if (!lines.length) return messages;
  const head = lines.join('\n');
  const targeted = new Set(messages.map((m) => m.playerId));
  return [
    ...messages.map((m) => ({ ...m, text: `${head}\n${m.text}`, textIfHeld: head })),
    ...game.roster.filter((p) => !targeted.has(p.id)).map((p) => ({ playerId: p.id, roundId, chatId: p.chatId, text: head })),
  ];
}

// The next Zone to close (the first open one in list order), if the control is offered now.
function nextZone(game: Game, control: Control): { refusal: string } | { zones: ZoneState[]; i: number; zone: ZoneState } {
  const round = game.round;
  const state = panelState(round ?? null);
  if (!round || !availableControls(state, round.mode, { arenaPending: false, returnedRotationFired: false })[control]) {
    return { refusal: `Not offered: the Round is ${state}.` };
  }
  const zones = round.zones ?? [];
  const i = zones.findIndex((z) => z.closed === null);
  return i < 0 ? { refusal: 'Every Zone is closed.' } : { zones, i, zone: zones[i] };
}

const written = (game: Game, zones: ZoneState[]): Outcome => ({ roundId: game.config!.currentRoundId!, round: { zones }, messages: [] });

// Close Zone early: the warning goes out at the next Rotation and the closure at the one after. Later Zones keep their Rotations.
export function closeZoneEarly(game: Game): Outcome {
  const next = nextZone(game, 'Close Zone early');
  if ('refusal' in next) return next;
  const { zones, i, zone } = next;
  const at = game.round!.currentRotation + 2;
  if (zone.warned !== null) return { refusal: `${zone.name}'s warning is already out: it closes at Rotation ${zone.closesOnRotation}.` };
  if (at >= zone.closesOnRotation) return { refusal: `${zone.name} already closes at Rotation ${zone.closesOnRotation}, the earliest it can.` };
  return written(game, zones.map((z, j) => (j === i ? { ...z, closesOnRotation: at } : z)));
}

// Hold Zone: the next Zone and every later one close one Rotation later, no cap. A warning already out is cleared, so the
// Zone is warned again at the step before its new closing Rotation, with no separate announcement (admin 12, default).
export function holdZone(game: Game): Outcome {
  const next = nextZone(game, 'Hold Zone');
  if ('refusal' in next) return next;
  return written(game, next.zones.map((z, j) => (j < next.i ? z : { ...z, closesOnRotation: z.closesOnRotation + 1, warned: null })));
}
