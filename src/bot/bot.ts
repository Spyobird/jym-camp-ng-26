import { randomBytes } from 'node:crypto';
import { Bot, GrammyError } from 'grammy';
import type { Context } from 'grammy';
import type { InlineKeyboardMarkup, ReplyKeyboardMarkup } from 'grammy/types';
import { showMyCode } from '../engine/code.ts';
import { scan } from '../engine/scan.ts';
import type { Account, Players } from '../store/players.ts';
import type { Outcome } from '../engine/round.ts';
import type { Rounds } from '../store/rounds.ts';
import type { Live } from '../store/live.ts';
import { searchNamelist } from '../store/namelist.ts';
import { alreadyClaimed, alreadyOnRoster, badJoinLink, isThisYou, joinPrompt, noMatch, saidNo, tooManyMatches, tryAgain, whichOne } from './messages.ts';
import { photoSender, reason, SEND_TIMEOUT_MS, showMyCodeButton, showMyCodeKeyboard, showMyCodeLabel } from './sendQueue.ts';
import type { Signal } from './sendQueue.ts';

// A code's token: 16 random bytes, base64url, 22 characters (fits the deep-link payload's A-Z a-z 0-9 _ -).
export const newToken = () => randomBytes(16).toString('base64url');

const STALE_CODE_REQUEST_MS = 2 * 60_000;

// publicBaseUrl: for a code whose Hitman is on the Portal.
// sendText: the send queue's photo send, so Is this you? and Joined share its file_id path; awaited, so replies keep their order.
export function createBot(token: string, players: Players, rounds: Rounds, cache: Live, sendText = photoSender(), publicBaseUrl?: string) {
  const bot = new Bot(token);

  // Private chats only: a /start in a group would store the group as the player's chat.
  bot.use((ctx, next) => (ctx.chat?.type === 'private' ? next() : undefined));

  // A waking instance (registration day scales to zero) handles its first update before the cache has loaded: wait for it.
  bot.use(async (_ctx, next) => (await cache.ready, next()));

  // A failed scan or code request says so, so the player taps again.
  const orTryAgain = (ctx: Context, command: Promise<Outcome>) =>
    command.catch(async (err) => {
      console.error('Scan or code request failed:', reason(err));
      await ctx.reply(tryAgain(), { reply_markup: showMyCodeKeyboard });
    });

  // Show my code, from a button or /code. The photo goes out through the send queue; a refusal is a direct reply.
  async function code(ctx: Context) {
    const outcome = await orTryAgain(ctx, rounds.runCommand((game) => showMyCode(game, String(ctx.from!.id), newToken(), Date.now(), ctx.me.username!, publicBaseUrl))); // every bot has a username
    if (outcome && 'refusal' in outcome && outcome.refusal) await ctx.reply(outcome.refusal, { reply_markup: showMyCodeKeyboard });
  }
  // A /code or keyboard tap more than 2 minutes old (replayed after an outage) gets no code and no reply: a fresh scannable
  // code could turn a pull made during the outage into a Kill (ticket 39, the user's decision).
  // shortcut: an inline button tap has no timestamp in Telegram's callback query, so an old tap still mints; no fix without one.
  const codeUnlessStale = (ctx: Context) => (Date.now() - ctx.msg!.date * 1000 > STALE_CODE_REQUEST_MS ? undefined : code(ctx));
  bot.command('code', codeUnlessStale);
  bot.hears(showMyCodeLabel, codeUnlessStale); // before the name search, so the label is never searched as a name
  bot.callbackQuery('code', async (ctx) => {
    await ctx.answerCallbackQuery().catch((err) => console.error('answerCallbackQuery failed:', reason(err))); // e.g. "query is too old": still mint
    await code(ctx);
  });

  // The bot keeps no join state: whether an account is on the Roster comes from the live cache, and the claim's
  // transaction re-checks it. An old update is judged against the state when it is handled.
  const onRoster = (ctx: Context) => cache.state().roster.find((p) => p.id === String(ctx.from!.id));
  const account = (ctx: Context): Account => ({
    userId: String(ctx.from!.id),
    chatId: ctx.chat!.id,
    telegramName: [ctx.from!.first_name, ctx.from!.last_name].filter(Boolean).join(' '),
    username: ctx.from!.username ?? null,
  });
  // A direct reply with the entry's photo, timed out like the queue's sends. A failure other than a 403 sends the text
  // once, so a broken photo never loses a Joined whose claim has committed.
  const replyWithPhoto = (ctx: Context, text: string, entryId: string, reply_markup: InlineKeyboardMarkup | ReplyKeyboardMarkup) =>
    sendText(ctx.api, ctx.chat!.id, text, entryId, { reply_markup }, AbortSignal.timeout(SEND_TIMEOUT_MS) as Signal).catch((err) => {
      if (err instanceof GrammyError && err.error_code === 403) throw err;
      console.error(`Photo reply ${entryId} failed, sent as text:`, reason(err));
      return ctx.api.sendMessage(ctx.chat!.id, text, { reply_markup }, AbortSignal.timeout(SEND_TIMEOUT_MS) as Signal);
    });
  const askIsThisYou = async (ctx: Context, entryId: string) => {
    const entry = cache.state().namelist[entryId];
    if (!entry) return ctx.reply(noMatch()); // a button for a vanished entry
    if (entry.claimedBy) {
      // A stale pick: button for an entry claimed since: no photo to an unverified account; a name-search try, so flagged.
      await players.flag(account(ctx), [entryId]);
      return ctx.reply(alreadyClaimed());
    }
    const buttons = [[{ text: 'Yes', callback_data: `yes:${entryId}` }, { text: 'No', callback_data: 'no' }]];
    return replyWithPhoto(ctx, isThisYou(entry.name), entryId, { inline_keyboard: buttons });
  };

  // The claim's reply: Joined (or a late joiner's) with [Show my code], or a refusal. badEntry is the caller's.
  async function claim(ctx: Context, entryId: string) {
    const decision = await players.claim(account(ctx), entryId);
    if (decision.result === 'onRoster') await ctx.reply(alreadyOnRoster(decision.name));
    if (decision.result === 'alreadyClaimed') await ctx.reply(alreadyClaimed());
    // The Round state when the entry was claimed chose the reply (Joined, or a late joiner's), with the player's own photo.
    if (decision.result === 'joined') await replyWithPhoto(ctx, decision.reply, entryId, showMyCodeButton);
    return decision.result;
  }

  // A /start join_<entryId> payload is a join link: it claims at once, with no Is this you? (the desk GM watches).
  // Any other payload is a scan, from anyone; both phones hear back through the send queue. The tap time is the
  // message date. Without a payload it is the Join prompt; on the Roster already: no reply.
  bot.command('start', async (ctx) => {
    if (ctx.match.startsWith('join_')) {
      const entryId = ctx.match.slice(5);
      // Only a well-formed ID becomes a document path.
      if (!/^[\w-]{1,64}$/.test(entryId) || (await claim(ctx, entryId)) === 'badEntry') await ctx.reply(badJoinLink());
      return;
    }
    if (ctx.match) {
      const scanner = { scannerId: String(ctx.from!.id), scannerChatId: ctx.chat.id, tapAt: ctx.msg.date * 1000, now: Date.now() };
      await orTryAgain(ctx, rounds.runCommand((game) => scan(game, scanner), ctx.match));
      return;
    }
    if (!onRoster(ctx)) await ctx.reply(joinPrompt());
  });

  // Typed text from an account not on the Roster is a name search on the Namelist (spec, Join flow, Name search).
  bot.on('message:text', async (ctx) => {
    if (ctx.msg.text.startsWith('/') || onRoster(ctx)) return; // a command is never a name
    const namelist = cache.state().namelist;
    const answer = searchNamelist(ctx.msg.text, namelist);
    if (answer.result === 'one') await askIsThisYou(ctx, answer.id);
    if (answer.result === 'several') {
      const buttons = answer.ids.map((id) => [{ text: namelist[id].name, callback_data: `pick:${id}` }]);
      await ctx.reply(whichOne(), { reply_markup: { inline_keyboard: buttons } });
    }
    if (answer.result === 'tooMany') await ctx.reply(tooManyMatches());
    if (answer.result === 'claimed') {
      if (answer.ids.length) await players.flag(account(ctx), answer.ids);
      await ctx.reply(alreadyClaimed());
    }
    if (answer.result === 'none') await ctx.reply(noMatch());
  });

  // The join buttons: pick:<entryId>, yes:<entryId>, no. The entry ID pattern keeps the data a valid document path.
  bot.callbackQuery(/^(?:(pick|yes):([\w-]+)|no)$/, async (ctx) => {
    await ctx.answerCallbackQuery().catch((err) => console.error('answerCallbackQuery failed:', reason(err)));
    const player = onRoster(ctx);
    if (player) return ctx.reply(alreadyOnRoster(player.name));
    const [, action, entryId] = ctx.match;
    if (!action) return ctx.reply(saidNo());
    if (action === 'pick') return askIsThisYou(ctx, entryId);
    if ((await claim(ctx, entryId)) === 'badEntry') await ctx.reply(noMatch());
  });

  bot.catch((err) => console.error('Bot handler failed:', reason(err)));
  return bot;
}
