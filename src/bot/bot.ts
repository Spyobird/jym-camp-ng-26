import { randomBytes } from 'node:crypto';
import { Bot } from 'grammy';
import type { Context } from 'grammy';
import { showMyCode } from '../engine/code.ts';
import { scan } from '../engine/scan.ts';
import type { Players } from '../store/players.ts';
import type { Rounds } from '../store/rounds.ts';
import { askAgain, joinPrompt, nameAcceptedAfterAskAgain, nameTaken } from './messages.ts';
import { showMyCodeButton } from './sendQueue.ts';

// A code's token: 16 random bytes, base64url, 22 characters (fits the deep-link payload's A-Z a-z 0-9 _ -).
export const newToken = () => randomBytes(16).toString('base64url');

const STALE_CODE_REQUEST_MS = 2 * 60_000;

export function createBot(token: string, players: Players, rounds: Rounds) {
  const bot = new Bot(token);

  // Private chats only: a /start in a group would store the group as the player's chat.
  bot.use((ctx, next) => (ctx.chat?.type === 'private' ? next() : undefined));

  // Show my code, from the button or /code. The photo goes out through the send queue; a refusal is a direct reply.
  async function code(ctx: Context) {
    const outcome = await rounds.runCommand((game) => showMyCode(game, String(ctx.from!.id), newToken(), Date.now(), ctx.me.username!)); // every bot has a username
    if ('refusal' in outcome && outcome.refusal) await ctx.reply(outcome.refusal);
  }
  // A /code more than 2 minutes old (replayed after an outage) gets no code and no reply: a fresh scannable code could
  // turn a pull made during the outage into a Kill (ticket 39, the user's decision).
  // shortcut: a button tap has no timestamp in Telegram's callback query, so an old tap still mints; no fix without one.
  bot.command('code', (ctx) => (Date.now() - ctx.msg.date * 1000 > STALE_CODE_REQUEST_MS ? undefined : code(ctx)));
  bot.callbackQuery('code', async (ctx) => {
    await ctx.answerCallbackQuery().catch((err) => console.error('answerCallbackQuery failed:', err)); // e.g. "query is too old": still mint
    await code(ctx);
  });

  // A /start payload is a scan, from anyone; both phones hear back through the send queue. The tap time is the
  // message date. Without a payload it is a join; on the Roster already: no reply.
  bot.command('start', async (ctx) => {
    if (ctx.match) {
      const scanner = { scannerId: String(ctx.from!.id), scannerChatId: ctx.chat.id, tapAt: ctx.msg.date * 1000, now: Date.now() };
      await rounds.runCommand((game) => scan(game, scanner), ctx.match);
      return;
    }
    if (!(await players.startJoin(String(ctx.from!.id), ctx.chat.id))) return;
    await ctx.reply(joinPrompt());
  });

  bot.on('message:text', async (ctx) => {
    if (ctx.msg.text.startsWith('/')) return; // a command is never a name
    const decision = await players.submitName(String(ctx.from.id), ctx.msg.text);
    if (decision.result === 'empty') await ctx.reply(decision.askedAgain ? askAgain() : joinPrompt());
    if (decision.result === 'taken') await ctx.reply(nameTaken(decision.holder));
    if (decision.result === 'accepted' && decision.askedAgain) await ctx.reply(nameAcceptedAfterAskAgain(decision.name));
    // The reply was chosen by the Round state when the name was accepted (Joined, or a late joiner's).
    else if (decision.result === 'accepted') await ctx.reply(decision.reply!, { reply_markup: showMyCodeButton });
  });

  bot.catch((err) => console.error('Bot handler failed:', err.error));
  return bot;
}
