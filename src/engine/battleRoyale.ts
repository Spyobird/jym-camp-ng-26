import { roundStartBattleRoyale } from '../bot/messages.ts';
import type { Participant } from './round.ts';
import { DEFAULT_ROTATION_MINUTES, rotationRefusal } from './clock.ts';
import { notOffered } from './controls.ts';
import { revive } from './corrections.ts';
import { afterWrites, livingCount } from './living.ts';
import { freshRotation } from './pause.ts';
import { nextPhase } from './phase.ts';
import { startRound } from './round.ts';
import type { BattleRoyaleSettings, Game, Outcome } from './round.ts';
import { withZoneLines, zoneStep } from './zones.ts';

// Why the setup fails, or undefined (spec Open questions, engine 4, default): Zone names non-empty; closing Rotations whole
// numbers of at least 1, non-decreasing in list order (Zones may share one); trigger count at least 2; an arena name typed.
// The settings come straight from the panel, so every field is checked for its type.
export function battleRoyaleRefusal({ zones, arenaTriggerCount, arenaName, rotationMinutes = DEFAULT_ROTATION_MINUTES }: BattleRoyaleSettings): string | undefined {
  const length = rotationRefusal(rotationMinutes);
  if (length) return length;
  if (!Array.isArray(zones)) return 'List the Zones.';
  for (const [i, zone] of zones.entries()) {
    if (typeof zone?.name !== 'string' || !zone.name.trim()) return `Zone ${i + 1} needs a name.`;
    if (!Number.isInteger(zone.closesOnRotation) || zone.closesOnRotation < 1) return `${zone.name} must close on a whole Rotation number of at least 1.`;
    if (i > 0 && zone.closesOnRotation < zones[i - 1].closesOnRotation) return `${zone.name} closes before the Zone above it: list Zones in closing order.`;
  }
  if (!Number.isInteger(arenaTriggerCount) || arenaTriggerCount < 2) return 'The living count that triggers the Final arena must be a whole number of at least 2.';
  if (typeof arenaName !== 'string' || !arenaName.trim()) return "Type the Final arena's name.";
}

// Start Round in Battle Royale: no time limit; Rotation zero fires at once.
export function startBattleRoyale(game: Game, settings: BattleRoyaleSettings, now: number, rng: () => number): Outcome {
  // The trigger number is at least 2 and below the Roster count, so two players can never start. A running Round is startRound's refusal.
  if (game.roster.length < 3 && !notOffered(game, 'Start Round')) return { refusal: `Battle Royale needs at least three players on the Roster; it has ${game.roster.length}.` };
  // At or above the Roster count, the first death would set the trigger, and the count would hold it against Undo.
  const invalid =
    battleRoyaleRefusal(settings) ??
    (settings.arenaTriggerCount >= game.roster.length ? `The living count that triggers the Final arena must be below the Roster count, which is ${game.roster.length}.` : undefined);
  const rotationMinutes = settings.rotationMinutes ?? DEFAULT_ROTATION_MINUTES;
  const stored: BattleRoyaleSettings = invalid
    ? settings
    : {
        zones: settings.zones.map(({ name, closesOnRotation }) => ({ name: name.trim(), closesOnRotation })),
        arenaTriggerCount: settings.arenaTriggerCount,
        arenaName: settings.arenaName.trim(),
        rotationMinutes,
      };
  const outcome = startRound(game, 'Battle Royale', stored, invalid, (target) => roundStartBattleRoyale(target, rotationMinutes), now, rng);
  if ('refusal' in outcome) return outcome;
  // Rotation zero runs the Zone step too: a Zone closing on Rotation 1 is warned in the Round start message.
  const zones = zoneStep(stored.zones.map((z) => ({ ...z, warned: null, closed: null })), 0, rotationMinutes);
  return { ...outcome, round: { ...outcome.round, zones: zones.zones }, messages: withZoneLines(outcome.messages, zones.lines, game, outcome.roundId) };
}

// Revive. In a Battle Royale Wrap-up entered at last alive, a Revive that brings the living count to two or more reopens
// play with a fresh Rotation, numbered and anchored as on Resume (spec Open questions, engine 7). The revived player reads
// the Revive message, then everyone the Resume message (bot 14). A Wrap-up entered by End Round now is never reopened.
export function reviveAndReopen(game: Game, playerId: string, now: number, rng: () => number): Outcome {
  const revived = revive(game, playerId);
  const round = game.round;
  if ('refusal' in revived || !round || !nextPhase(round, 'revive reopens', { mode: round.mode, arenaPending: false })) return revived;
  const participants = afterWrites(game, revived.participants);
  if (livingCount(participants) < 2) return revived;

  // A Wrap-up reached in the Safe period (scoreboard frozen) reopens into the Safe period again: the trigger is set again.
  const fresh = freshRotation({ ...game, participants }, round.scoreboardFrozen ? { arenaRequestedAt: now } : {}, now, rng);
  if ('refusal' in fresh) return fresh;
  const writes: Record<string, Partial<Participant>> = { ...revived.participants };
  for (const [id, w] of Object.entries(fresh.participants ?? {})) writes[id] = { ...writes[id], ...w };
  return { ...fresh, deaths: revived.deaths, participants: writes, messages: [...revived.messages, ...fresh.messages] };
}
