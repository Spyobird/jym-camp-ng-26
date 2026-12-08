// The message catalogue (spec, Message catalogue): each function returns the exact text sent.

export const joinPrompt = () =>
  '🕶 The agency has been expecting you.\n' +
  'What do they call you around camp? First name and surname initial, like "Sarah T".';

export const nameTaken = (holder: string) => `🕶 We already have a ${holder} on file. Give me your name again, with your full surname.`;

export const askAgain = () => "🕶 HQ can't read your file. Give me your name again: first name and surname initial.";

// Not in the spec (Open questions, bot 9): a default Handler-voice line for the user to review.
export const nameAcceptedAfterAskAgain = (name: string) => `🕶 Got it. You're on the books as ${name}.`;

export const joined = (name: string) =>
  `🕶 You're on the books, ${name}.\n` +
  'Sit tight until the Round starts. If someone pulls your sash, tap Show my code and let them scan it. Die with dignity.';

export const showMyCodeCaption = (name: string) => `💀 ${name}\nHold this up for your Hitman's camera. It burns in 2 minutes.`;

export const codeRefusedNoRound = (name: string) => `🕶 No Round is running. You're on the books as ${name}.`;

export const codeRefusedDead = () => "💀 You're already down. Nothing to show.";

export const codeRefusedNoKillPhase = () => '🕶 Nobody is fair game right now. If your sash was pulled before the stop, report to HQ.';

// Not in the spec (Open questions, bot 3): default Handler-voice lines for the user to review.
export const codeRefusedWaiting = () => "🕶 You're not in play yet. Your Target arrives at the next Rotation.";
export const codeRefusedNotInRound = () => "🕶 You're in from the next Round. Nothing to show yet.";

export const roundStartDeathmatch = (timeLimitMinutes: number, target: string) =>
  `🎯 Deathmatch is live. ${timeLimitMinutes} minutes, most Kills wins. Expect a new Target every 5 minutes.\n` +
  `Your Target: ${target}`;

export const newTarget = (target: string) => `🎯 New Target\n${target}`;
