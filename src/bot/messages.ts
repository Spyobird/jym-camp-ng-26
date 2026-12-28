// The message catalogue (spec, Message catalogue): each function returns the exact text sent.

// Joining by name search: lines marked "(draft)" in the spec (Open questions, Namelist and photos 8).
export const joinPrompt = () => '🕶 Good day, 47.\nTo get your initialisation out of the way, please provide your name, the way you signed up for camp.';

export const isThisYou = (name: string) => `🕶 Is this you?\n${name}`;

export const whichOne = () => '🕶 A few files match. Which one is you?';

export const tooManyMatches = () => '🕶 Too many files match that. Give me more of your name.';

export const noMatch = () => '🕶 Nobody by that name on my list. Try again the way you signed up, or see HQ.';

export const saidNo = () => '🕶 Then give me your name again, the way you signed up. Not on my list? See HQ.';

export const alreadyClaimed = () => "🕶 Someone already holds that file. See HQ and they'll sort it out.";

export const badJoinLink = () => '🕶 That link is no good. Type your name instead.';

export const alreadyOnRoster = (name: string) => `🕶 You're already on the books as ${name}. If that's wrong, see HQ.`;

export const askAgain = () => "🕶 Apologies 47, the ICA can't match you to your file. Give me your name again, the way you signed up.";

export const joined = (name: string) =>
  `🕶 Welcome to the ICA, ${name}.\n` +
  'Sit tight until the Round starts. If someone pulls your sash, tap Show my code and let them scan it. Keep our honour sacred.';

export const lateJoinerDeathmatch = (name: string) =>
  `🕶 You're on the books, ${name}. A Round is already running. Your first Target will be given at the next Rotation.`;

export const lateJoinerClosed = (name: string) =>
  `🕶 You're on the books, ${name}, but this Round is closed to new agents. You'll begin in the next one.`;

export const removedFromRoster = () => "🕶 47, the ICA has pulled your file. If that's a mistake, send /start and give me your name again.";

export const showMyCodeCaption = (name: string) => `💀 ${name}\nThat's it, 47. Hold this up for your Hitman's camera. It burns in 2 minutes.`;

// Not in the spec before ticket 53: a scan or a code request that failed on our side, for the user to review.
export const tryAgain = () => "🕶 That didn't go through, 47. Try again.";

export const codeRefusedNoRound = (name: string) => `🕶 No Round is running. You're on the books as ${name}.`;

export const codeRefusedDead = () => "💀 You're already down, 47. Nothing to show.";

export const codeRefusedNoKillPhase = () => '🕶 Nobody is fair game right now. If your sash was pulled before the stop, report to HQ.';

// Not in the spec (Open questions, bot 3): default Handler-voice lines for the user to review.
export const codeRefusedWaiting = () => "🕶 You're not in play yet. Your Target arrives at the next Rotation.";
export const codeRefusedNotInRound = () => "🕶 You're in from the next Round. Nothing to show yet.";
// Not in the spec (ticket 38, Open questions, bot 4): default Handler-voice line for the user to review.
export const codeRefusedArena = () => '🕶 No codes in the arena. The GM there has the last word.';
// Not in the spec (web-portal ticket 04): default Handler-voice line for the user to review.
export const codeRefusedNoLink = () => "🕶 I can't make your code just yet. Try again in a minute, or go to HQ.";

// The Round's Rotation length, as the messages say it.
const minutes = (n: number) => `${n} ${n === 1 ? 'minute' : 'minutes'}`;

export const roundStartDeathmatch = (timeLimitMinutes: number, target: string, rotationMinutes: number) =>
  `🎯 Deathmatch is live, 47. I repeat, we are live.\n${timeLimitMinutes} minutes, most Kills wins. Expect a new Target every ${minutes(rotationMinutes)}.\n` +
  `Your Target: ${target}`;

export const roundStartBattleRoyale = (target: string, rotationMinutes: number) =>
  `🎯 Battle Royale is live, 47. One life, last one standing wins.\nNew Target every ${minutes(rotationMinutes)}. Zones will close, so pay attention to my warnings.\n` +
  `Your Target: ${target}`;

// Zone broadcasts, one line each. Not in the spec (ticket 36 defaults, Handler voice, for the user to review): the wording
// for two or more Zones at once, and a closure that leaves no Zone open.
const listed = (names: string[]) => new Intl.ListFormat('en').format(names);

export const zoneWarning = (zones: string[], rotationMinutes: number) =>
  `⚠️ ${listed(zones)} ${zones.length > 1 ? 'close' : 'closes'} in ${minutes(rotationMinutes)}. Begin your evac now, 47.`;

export const zoneClosure = (zones: string[], stillOpen: string[]) =>
  `⛔ ${listed(zones)} ${zones.length > 1 ? 'are' : 'is'} closed. ${stillOpen.length ? `Still open: ${stillOpen.join(', ')}.` : 'No Zones left open.'}`;

export const safePeriod = (arenaName: string, rotationMinutes: number) =>
  `⚠️ Ceasefire. No Kills for ${minutes(rotationMinutes)}. Every Zone is closed. Get to the ${arenaName}: the Final arena is next.`;

export const finalArena = (arenaName: string) =>
  `⚠️ Final arena is live. No more Targets. Every survivor is fair game. The GM at the ${arenaName} has the last word.`;

// Two Target blocks: newTarget under another line of the same message (a Zone line, Resume) and after a Kill by scan;
// newTargetAlone when the block is the whole message (a Rotation with no Zone line, a re-sent Target).
export const newTarget = (target: string) => `🎯 New Target\n${target}`;

export const newTargetAlone = (target: string) => `🎯 47, here is your new target:\n${target}`;

export const inheritedTarget = (target: string) => `🎯 New Target. Your last one is already down.\n${target}`;

export const killByScan = (dead: string, kills: number) => `✅ ${dead} is down. Well done, 47. That's ${kills}.`;

// The Hitman tapped Start again on a code that already gave them the Kill.
export const killOnRecord = () => '✅ That one is already on the record, 47.';

export const killAtHq = (dead: string, kills: number) => `✅ The ICA has confirmed it: ${dead} is down. That's ${kills}. Keep going, 47.`;

export const returnedFromJail = () => "🕶 Welcome back, 47. Stay at HQ. Your Target arrives at the next Rotation.";

export const revived = (targetComing: boolean) =>
  `🕶 HQ has struck your death from the record. You're alive, 47.${targetComing ? ' Target arrives at the next Rotation.' : ''}`;

export const killTakenAway = (dead: string, kills: number) => `✅ Correction from HQ: ${dead} was not your Kill. You're back to ${kills}.`;

export const killGiven = (dead: string, kills: number) => `✅ Correction from HQ: ${dead} was yours after all. That's ${kills}.`;

export const bonusKillGiven = (amount: number, kills: number) => `✅ HQ credits you ${amount} for the side job. That's ${kills}. Keep going, 47.`;

export const bonusKillTakenBack = (amount: number, kills: number) => `✅ Correction from HQ: ${amount} taken off your count. You're back to ${kills}.`;

export const death = (mode: 'Deathmatch' | 'Battle Royale') =>
  mode === 'Deathmatch'
    ? "💀 You're down, 47.\nReport back to HQ now. Hands off every sash until you're back."
    : "💀 You're down, 47.\nReport back to HQ. You're an NPC for the rest of this Round: sash stays on, and you can't kill or be killed.";

// Scan refusals: [line to the scanner, line to the code's owner]. owner is the code owner's name.
export const scanRefused = {
  'Not your Target': (owner: string) => [
    `❌ No Kill. ${owner} is a non-target. Leave them be. If you pulled them before your new Target came, take them to HQ.`,
    "❌ That scan didn't count. If your sash was pulled, report to HQ. If not, you're still alive, 47. Get back to business.",
  ],
  'Code expired or used': () => ['❌ That code is dead. Have your target show a fresh one.', '❌ Your code burned out. Tap Show my code again.'],
  'Safe period, Pause or Wrap-up': () => [
    '❌ CEASEFIRE. Stand down for the time being, 47.',
    "❌ That scan didn't count. If your sash was pulled before the stop, report to HQ.",
  ],
  // Not in the spec (ticket 38, Open questions, bot 4): default Handler-voice lines for the user to review.
  'Final arena': () => ['❌ No Kill. Targets are over. The arena GM has the last word.', "❌ That scan didn't count. The arena GM has the last word."],
  'Scan arrived late': (owner: string) => [
    `❌ That scan reached me too late. Take ${owner} to HQ to make it count.`,
    '❌ A scan of your code came in too late. If your sash was pulled, report to HQ.',
  ],
  'You are dead': () => [
    "❌ No Kill. You're down yourself. If you pulled first, take it up with HQ.",
    "❌ That scan didn't count. If your sash was pulled, report to HQ.",
  ],
} satisfies Record<string, (owner: string) => [string, string]>;

export const paused = () => '⏸ ROUND PAUSE. Hold where you are, 47. Nobody is fair game. If your sash was pulled before now, report to HQ.';

// Resume: this line above the new Target for players in the ring; alone for everyone else (Open questions, bot 14).
export const backOn = () => '▶️ We are live again, 47.';

export const wrapUp = () => "⏹ Time's up, 47. Stand down. If your sash was pulled and never scanned, report to HQ now. Results soon.";

export const resultDeathmatch = (lines: { position: number; name: string; kills: number }[], ownKills: number) =>
  ["🏆 Round over. Here's how you fare against the other agents:", ...lines.map((l) => `${l.position}. ${l.name}, ${l.kills}`), `Your count: ${ownKills}.`].join('\n');

export const resultBattleRoyale = (winner: string) => `🏆 Round over. Last one standing: ${winner}.`;

export const resultCalledEarly = () => '⏹ Round over. Called early, no winner.';

// A GM's Broadcast: the fixed first line, then the text exactly as typed (sent without parse_mode, so nothing is formatted).
export const broadcastMessage = (text: string) => `📣 Word from HQ, 47:\n${text}`;
