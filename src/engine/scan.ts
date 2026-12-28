import type { Outbound } from '../bot/sendQueue.ts';
import { killByScan, newTarget, scanRefused } from '../bot/messages.ts';
import { recordDeath } from './death.ts';
import { stopAtLastAlive } from './living.ts';
import type { Game, Outcome } from './round.ts';

const MAX_SCAN_AGE_MS = 30_000;
export const CODE_LIFETIME_MS = 2 * 60_000;

// A scan: /start <token> from scanner, tapped at tapAt (the message date), handled at now. game.code is the code
// looked up by the token, read in the same transaction. The checks run in the spec's order; the first refusal wins.
export function scan(
  game: Game,
  { scannerId, scannerChatId, tapAt, now }: { scannerId: string; scannerChatId: number | null; tapAt: number; now: number },
): Outcome {
  const code = game.code;
  const roundId = game.config?.currentRoundId ?? '';
  const scanner = (text: string): Outbound => ({ playerId: scannerId, roundId, chatId: scannerChatId, text });
  if (!code) return { refusal: 'Code expired or used', messages: [scanner(scanRefused['Code expired or used']()[0])] };

  const owner = game.roster.find((p) => p.id === code.owner);
  const refuse = (refusal: keyof typeof scanRefused): Outcome => {
    // shortcut: an owner off the Roster (removed) is named "That player" and not told, use game.names if GMs want the name.
    // Remove cancels no code: a removed owner's live code is refused as Not your Target by the alive check below.
    const [toScanner, toOwner] = scanRefused[refusal](owner?.name ?? 'That player');
    const messages = [scanner(toScanner)];
    if (owner) messages.push({ playerId: owner.id, roundId, chatId: owner.chatId, text: toOwner, ...(refusal === 'Code expired or used' ? { showMyCode: true } : {}) });
    return { refusal, messages };
  };

  const round = game.round;
  if (now - tapAt > MAX_SCAN_AGE_MS) return refuse('Scan arrived late');
  if (code.state !== 'live' || tapAt > code.mintedAt + CODE_LIFETIME_MS || code.round !== game.config?.currentRoundId) {
    return refuse('Code expired or used');
  }
  if (round?.state !== 'In play') return refuse(round?.state === 'Final arena' ? 'Final arena' : 'Safe period, Pause or Wrap-up');
  if (scannerId !== code.hitman || scannerId === code.owner || game.participants[code.owner]?.state !== 'alive') return refuse('Not your Target');
  if (game.participants[scannerId]?.state === 'dead') return refuse('You are dead');

  const recorded = recordDeath(game, { playerId: code.owner, pullerId: scannerId, source: 'scan', at: tapAt });
  if ('refusal' in recorded) return refuse('Not your Target'); // unreachable: check 5 refuses a dead owner
  const { kills, hitmanId, inheritedTargetId, ...outcome } = recorded;
  const inherited = hitmanId === scannerId && inheritedTargetId ? game.roster.find((p) => p.id === inheritedTargetId) : undefined;
  // The Kill, then the inherited Target as its own message, so the photo sits only under the Target's name (Voice rules 8).
  const messages = [...outcome.messages, scanner(killByScan(owner!.name, kills!))];
  if (inherited) messages.push({ ...scanner(newTarget(inherited.name)), targetRotation: round.currentRotation, photoEntryId: inherited.entryId });
  return stopAtLastAlive(game, { ...outcome, code: { ...code, state: 'used' }, messages }, now);
}
