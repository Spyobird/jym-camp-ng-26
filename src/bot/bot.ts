import { Bot, InlineKeyboard } from 'grammy';
import type { Players } from '../store/players.ts';
import { askAgain, joined, joinPrompt, nameAcceptedAfterAskAgain, nameTaken } from './messages.ts';

const showMyCodeButton = new InlineKeyboard().text('Show my code', 'code');

export function createBot(token: string, players: Players) {
  const bot = new Bot(token);

  // Private chats only: a /start in a group would store the group as the player's chat.
  bot.use((ctx, next) => (ctx.chat?.type === 'private' ? next() : undefined));

  // A /start payload is a deep link (a scan), not a join. On the Roster already: no reply.
  bot.command('start', async (ctx) => {
    if (ctx.match || !(await players.startJoin(String(ctx.from!.id), ctx.chat.id))) return;
    await ctx.reply(joinPrompt());
  });

  bot.on('message:text', async (ctx) => {
    if (ctx.msg.text.startsWith('/')) return; // a command is never a name
    const decision = await players.submitName(String(ctx.from.id), ctx.msg.text);
    if (decision.result === 'empty') await ctx.reply(decision.askedAgain ? askAgain() : joinPrompt());
    if (decision.result === 'taken') await ctx.reply(nameTaken(decision.holder));
    if (decision.result === 'accepted' && decision.askedAgain) await ctx.reply(nameAcceptedAfterAskAgain(decision.name));
    // The one place the reply is chosen by Round state: no Round yet; late joiners come with ticket 32.
    else if (decision.result === 'accepted') await ctx.reply(joined(decision.name), { reply_markup: showMyCodeButton });
  });

  bot.catch((err) => console.error('Bot handler failed:', err.error));
  return bot;
}
