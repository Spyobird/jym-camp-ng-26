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

export const roundStartDeathmatch = (timeLimitMinutes: number, target: string) =>
  `🎯 Deathmatch is live. ${timeLimitMinutes} minutes, most Kills wins. Expect a new Target every 5 minutes.\n` +
  `Your Target: ${target}`;
