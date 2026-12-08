import { expect, it } from 'vitest';
import { createBot } from './bot.ts';
import { decideName } from '../store/players.ts';
import { joinRound } from '../engine/roster.ts';
import type { Player, Players } from '../store/players.ts';
import type { Rounds } from '../store/rounds.ts';
import type { Game, Outcome } from '../engine/round.ts';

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
        if (!decision.askedAgain) return { ...decision, reply: joinRound(undefined, undefined, decision.name).reply }; // no Round
      }
      return decision;
    },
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

// In-memory stand-in for runCommand: runs the command on a fixed Round state with the Roster from the player docs.
// state.code is looked up only by its own token.
function memoryRounds(docs = new Map<string, Player>(), state: Omit<Game, 'roster'> = { participants: {} }) {
  const outcomes: Outcome[] = [];
  const rounds: Rounds = {
    runCommand: async (command, codeToken) => {
      const roster = [...docs].filter(([, p]) => p.onRoster).map(([id, p]) => ({ id, name: p.name!, chatId: p.chatId, awaitingName: p.joinState === 'awaitingName' }));
      outcomes.push(command({ ...state, code: state.code?.token === codeToken ? state.code : undefined, roster }));
      return outcomes.at(-1)!;
    },
    current: async () => {
      throw new Error('not used by the bot');
    },
  };
  return { outcomes, rounds };
}

// Runs updates through the real handlers; outgoing API calls are captured instead of sent to Telegram.
// The text '[Show my code]' taps the inline button instead of sending a message.
function testBot(players = memoryPlayers().players, rounds = memoryRounds().rounds) {
  const bot = createBot('123:test', players, rounds);
  bot.botInfo = { id: 1, is_bot: true, first_name: 'Night Game', username: 'night_game_bot' } as typeof bot.botInfo;
  let calls: { method: string; payload: unknown }[] = [];
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload });
    return { ok: true, result: true } as never;
  });
  return async (from: number, text: string, date = Math.floor(Date.now() / 1000)) => {
    calls = [];
    const command = text.startsWith('/') ? [{ type: 'bot_command' as const, offset: 0, length: text.split(' ')[0].length }] : undefined;
    const chat = { id: from, type: 'private' as const, first_name: 'Ana' };
    const user = { id: from, is_bot: false, first_name: 'Ana' };
    await bot.handleUpdate(
      text === '[Show my code]'
        ? { update_id: 1, callback_query: { id: 'cb1', from: user, chat_instance: 'c', data: 'code', message: { message_id: 1, date, chat, text: 'Joined' } } }
        : { update_id: 1, message: { message_id: 1, date, chat, from: user, text, entities: command } },
    );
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
  expect(docs.get('1')).toMatchObject({ name: 'Sarah T', onRoster: true });
});

it('Show my code before any Round answers the button and refuses with the Roster name; /code does the same', async () => {
  const { docs, players } = memoryPlayers();
  const send = testBot(players, memoryRounds(docs).rounds);
  await send(42, '/start');
  await send(42, 'Ana L');
  const noRound = "🕶 No Round is running. You're on the books as Ana L.";
  expect(await send(42, '[Show my code]')).toEqual([
    { method: 'answerCallbackQuery', payload: { callback_query_id: 'cb1' } },
    ...reply(42, noRound),
  ]);
  expect(await send(42, '/code')).toEqual(reply(42, noRound));
});

it('Show my code in play mints a code with a 22-character base64url token and sends nothing directly (the queue sends the photo)', async () => {
  const { docs, players } = memoryPlayers();
  const state = {
    config: { currentRoundId: 'r1' },
    round: { mode: 'Deathmatch', state: 'In play', ring: ['1', '42'] } as Game['round'],
    participants: {},
  };
  const { outcomes, rounds } = memoryRounds(docs, state);
  const send = testBot(players, rounds);
  await send(42, '/start');
  await send(42, 'Ana L');
  expect(await send(42, '/code')).toEqual([]);
  expect(await send(42, '[Show my code]')).toEqual([{ method: 'answerCallbackQuery', payload: { callback_query_id: 'cb1' } }]);
  const tokens = outcomes.map((o) => ('code' in o ? o.code!.token : ''));
  for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9_-]{22}$/);
  expect(tokens[0]).not.toBe(tokens[1]);
  expect(outcomes[0]).toMatchObject({ code: { owner: '42', hitman: '1', round: 'r1', state: 'live' }, messages: [{ qr: `https://t.me/night_game_bot?start=${tokens[0]}` }] });

  // A /code more than 2 minutes old (replayed after an outage) mints nothing and gets no reply; one under 2 minutes old still mints.
  const now = Math.floor(Date.now() / 1000);
  expect(await send(42, '/code', now - 121)).toEqual([]);
  expect(outcomes).toHaveLength(2);
  await send(42, '/code', now - 110);
  expect(outcomes).toHaveLength(3);
});

it('/start <token> is a scan from anyone: the code is looked up by the token, the tap time is the message date, nothing is sent directly', async () => {
  const { docs } = memoryPlayers();
  docs.set('2', { chatId: 2, name: 'Ben K', onRoster: true, joinState: 'joined' });
  const code = { token: 'T'.repeat(22), owner: '2', hitman: '42', round: 'r1', mintedAt: 0, state: 'live' as const };
  const { outcomes, rounds } = memoryRounds(docs, { config: { currentRoundId: 'r1' }, participants: {}, code });
  const send = testBot(memoryPlayers().players, rounds);
  expect(await send(42, `/start ${code.token}`, 0)).toEqual([]); // the update's date is 0: long before now
  expect(outcomes[0]).toMatchObject({ refusal: 'Scan arrived late', messages: [{ chatId: 42 }, { chatId: 2 }] });
  expect(await send(42, '/start garbage', 0)).toEqual([]);
  expect(outcomes[1]).toEqual({ refusal: 'Code expired or used', messages: [{ playerId: '42', roundId: 'r1', chatId: 42, text: '❌ That code is dead. Have them show a fresh one.' }] });
});
