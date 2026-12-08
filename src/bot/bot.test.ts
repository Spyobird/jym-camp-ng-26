import { expect, it } from 'vitest';
import { createBot } from './bot.ts';
import { decideName } from '../store/players.ts';
import type { Player, Players } from '../store/players.ts';

const JOIN_PROMPT =
  '🕶 The agency has been expecting you.\nWhat do they call you around camp? First name and surname initial, like "Sarah T".';

// In-memory stand-in for the Firestore player store, applying the same join rules.
function memoryPlayers() {
  const docs = new Map<string, Player>();
  const players: Players = {
    startJoin: async (userId, chatId) => {
      if (docs.get(userId)?.onRoster) return false;
      docs.set(userId, { ...docs.get(userId), chatId, onRoster: false, joinState: 'awaitingName' });
      return true;
    },
    submitName: async (userId, typed) => {
      const decision = decideName(userId, typed, docs.get(userId), [...docs].map(([id, p]) => ({ id, ...p })));
      if (decision.result === 'accepted') {
        docs.set(userId, { ...docs.get(userId)!, name: decision.name, nameKey: decision.nameKey, onRoster: true, joinState: 'joined' });
      }
      return decision;
    },
    roster: async () => [...docs].filter(([, p]) => p.onRoster).map(([id, p]) => ({ id, name: p.name! })),
    rename: async () => {
      throw new Error('not used by the bot');
    },
    askAgain: async (userId) => {
      const player = docs.get(userId);
      if (!player?.onRoster) return undefined;
      docs.set(userId, { ...player, joinState: 'awaitingName' });
      return player.chatId;
    },
  };
  return { docs, players };
}

// Runs updates through the real handlers; outgoing API calls are captured instead of sent to Telegram.
function testBot(players = memoryPlayers().players) {
  const bot = createBot('123:test', players);
  bot.botInfo = { id: 1, is_bot: true, first_name: 'Night Game', username: 'night_game_bot' } as typeof bot.botInfo;
  let calls: { method: string; payload: unknown }[] = [];
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload });
    return { ok: true, result: true } as never;
  });
  return async (from: number, text: string) => {
    calls = [];
    const command = text.startsWith('/') ? [{ type: 'bot_command' as const, offset: 0, length: text.split(' ')[0].length }] : undefined;
    await bot.handleUpdate({
      update_id: 1,
      message: {
        message_id: 1,
        date: 0,
        chat: { id: from, type: 'private', first_name: 'Ana' },
        from: { id: from, is_bot: false, first_name: 'Ana' },
        text,
        entities: command,
      },
    });
    return calls;
  };
}

const reply = (chat_id: number, text: string) => [{ method: 'sendMessage', payload: { chat_id, text } }];

it('/start replies with the Join prompt, word for word, and waits for a name', async () => {
  const { docs, players } = memoryPlayers();
  const send = testBot(players);
  expect(await send(42, '/start')).toEqual(reply(42, JOIN_PROMPT));
  expect(docs.get('42')).toEqual({ chatId: 42, onRoster: false, joinState: 'awaitingName' });
});

it('a typed name is accepted with Joined and the Show my code button', async () => {
  const { docs, players } = memoryPlayers();
  const send = testBot(players);
  await send(42, '/start');
  expect(await send(42, '  Ana L ')).toEqual([
    {
      method: 'sendMessage',
      payload: {
        chat_id: 42,
        text: "🕶 You're on the books, Ana L.\nSit tight until the Round starts. If someone pulls your sash, tap Show my code and let them scan it. Die with dignity.",
        reply_markup: { inline_keyboard: [[{ text: 'Show my code', callback_data: 'code' }]] },
      },
    },
  ]);
  expect(docs.get('42')).toMatchObject({ name: 'Ana L', nameKey: 'anal', onRoster: true, joinState: 'joined' });
});

it("a name taken in another case or spacing is refused with the holder's name; the holder is not told", async () => {
  const { docs, players } = memoryPlayers();
  const send = testBot(players);
  await send(1, '/start');
  await send(1, 'Sarah T');
  await send(2, '/start');
  const calls = await send(2, 'sarah  t');
  expect(calls).toEqual(reply(2, '🕶 We already have a Sarah T on file. Give me your name again, with your full surname.'));
  expect(docs.get('2')).toMatchObject({ onRoster: false, joinState: 'awaitingName' });
  expect(docs.get('1')).toMatchObject({ name: 'Sarah T', onRoster: true });
  expect((await send(2, 'Sarah Tan'))[0].payload).toMatchObject({ text: expect.stringContaining('Sarah Tan.') });
});

it('an empty or whitespace-only name re-sends the Join prompt and keeps waiting', async () => {
  const { docs, players } = memoryPlayers();
  const send = testBot(players);
  await send(42, '/start');
  expect(await send(42, '   ')).toEqual(reply(42, JOIN_PROMPT));
  expect(docs.get('42')).toEqual({ chatId: 42, onRoster: false, joinState: 'awaitingName' });
});

it('a re-delivered name or /start from a player on the Roster changes nothing and sends nothing', async () => {
  const { docs, players } = memoryPlayers();
  const send = testBot(players);
  await send(42, '/start');
  await send(42, 'Ana L');
  const before = structuredClone(docs.get('42'));
  expect(await send(42, 'Ana L')).toEqual([]);
  expect(await send(42, 'Someone Else')).toEqual([]);
  expect(await send(42, '/start')).toEqual([]);
  expect(docs.get('42')).toEqual(before);
});

it('/start with a payload, typed text before /start, and a command while awaiting a name get no reply', async () => {
  const { docs, players } = memoryPlayers();
  const send = testBot(players);
  expect(await send(42, '/start abc123')).toEqual([]);
  expect(await send(42, 'Sarah T')).toEqual([]);
  expect(docs.size).toBe(0);
  await send(42, '/start');
  expect(await send(42, '/code')).toEqual([]);
  expect(docs.get('42')?.onRoster).toBe(false);
});

it('after Ask again, retyping the same name is accepted with the confirmation, sent only to that player', async () => {
  const { docs, players } = memoryPlayers();
  const send = testBot(players);
  await send(42, '/start');
  await send(42, 'Ana L');
  expect(await players.askAgain('42')).toBe(42);
  expect(docs.get('42')).toMatchObject({ name: 'Ana L', onRoster: true, joinState: 'awaitingName' });
  expect(await send(42, '/start')).toEqual([]); // on the Roster: no reply; the typed text is the name
  expect(await send(42, ' ana  l ')).toEqual(reply(42, "🕶 Got it. You're on the books as ana  l."));
  expect(docs.get('42')).toMatchObject({ name: 'ana  l', nameKey: 'anal', onRoster: true, joinState: 'joined' });
});

it("after Ask again, another player's name is refused and the player keeps waiting under the old name", async () => {
  const { docs, players } = memoryPlayers();
  const send = testBot(players);
  await send(1, '/start');
  await send(1, 'Sarah T');
  await send(42, '/start');
  await send(42, 'Ana L');
  await players.askAgain('42');
  expect(await send(42, 'SARAH T')).toEqual(reply(42, '🕶 We already have a Sarah T on file. Give me your name again, with your full surname.'));
  expect(await send(42, '  ')).toEqual(reply(42, "🕶 HQ can't read your file. Give me your name again: first name and surname initial."));
  expect(docs.get('42')).toMatchObject({ name: 'Ana L', onRoster: true, joinState: 'awaitingName' });
  expect(await players.roster()).toEqual([
    { id: '1', name: 'Sarah T' },
    { id: '42', name: 'Ana L' },
  ]);
});
