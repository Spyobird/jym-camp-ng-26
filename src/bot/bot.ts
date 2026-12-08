import { Bot } from 'grammy';
import { joinPrompt } from './messages.ts';

export function createBot(token: string) {
  const bot = new Bot(token);
  // A /start payload is a deep link (a scan), not a join.
  bot.command('start', (ctx) => (ctx.match ? undefined : ctx.reply(joinPrompt())));
  bot.catch((err) => console.error('Bot handler failed:', err.error));
  return bot;
}
