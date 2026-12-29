import { inspect } from 'node:util';
import { expect, it, vi } from 'vitest';
import { Timestamp } from '@google-cloud/firestore';
import { createBot } from './bot.ts';
import { photoSender } from './sendQueue.ts';
import { decideClaim } from '../store/players.ts';
import { newEntry } from '../store/namelist.ts';
import type { Entry } from '../store/namelist.ts';
import type { Player, Players } from '../store/players.ts';
import type { Rounds } from '../store/rounds.ts';
import type { Live, LiveState } from '../store/live.ts';
import type { Game, Outcome } from '../engine/round.ts';

const JOIN_PROMPT = '🕶 Good day, 47.\nTo get your initialisation out of the way, please provide your name, the way you signed up for camp.';
const JOINED = (name: string) =>
  `🕶 Welcome to the ICA, ${name}.\nSit tight until the Round starts. If someone pulls your sash, tap Show my code and let them scan it. Keep our honour sacred.`;

// In-memory stand-ins for the Namelist, the player documents and the live cache, with the claim on the same pure rule (no Round).
function memoryWorld(names: string[] = []) {
  const entries: Record<string, Entry> = Object.fromEntries(names.map((name, i) => [`e${i + 1}`, newEntry(name)]));
  const docs = new Map<string, Player>();
  const players: Players = {
    claim: async (account, entryId) => {
      const decision = decideClaim(account.userId, entries[entryId], docs.get(account.userId), undefined, undefined);
      if (decision.result === 'alreadyClaimed') entries[entryId].claimFlags.push({ at: 1, telegramName: account.telegramName, username: account.username });
      if (decision.result === 'joined') {
        entries[entryId].claimedBy = account.userId;
        const { chatId, telegramName, username } = account;
        docs.set(account.userId, { chatId, entryId, name: entries[entryId].name, telegramName, username, onRoster: true, joinedAt: Timestamp.now() });
      }
      return decision;
    },
    flag: async (account, ids) => {
      for (const id of ids) entries[id].claimFlags.push({ at: 1, telegramName: account.telegramName, username: account.username });
    },
  };
  const roster = () => [...docs].filter(([, p]) => p.onRoster).map(([id, p]) => ({ id, name: p.name, chatId: p.chatId, entryId: p.entryId ?? undefined }));
  const cache: Live = { state: () => ({ participants: {}, roster: roster(), names: {}, players: {}, deaths: {}, namelist: entries }) as LiveState };
  return { entries, docs, players, cache, roster };
}

// In-memory stand-in for runCommand: runs the command on a fixed Round state with the Roster from the world.
// state.code is looked up only by its own token.
function memoryRounds(world: ReturnType<typeof memoryWorld>, state: Omit<Game, 'roster'> = { participants: {} }) {
  const outcomes: Outcome[] = [];
  const rounds: Rounds = {
    runCommand: async (command, codeToken) => {
      outcomes.push(command({ ...state, code: state.code?.token === codeToken ? state.code : undefined, roster: world.roster() }));
      return outcomes.at(-1)!;
    },
    current: async () => {
      throw new Error('not used by the bot');
    },
  };
  return { outcomes, rounds };
}

// Runs updates through the real handlers; outgoing API calls are captured instead of sent to Telegram.
// Text in brackets taps an inline button with that callback data ('[Show my code]' is the code button) instead of sending a message.
// Photos are sent by the file_id already on the entry (the upload path is the send queue's tests).
// fail(method) gives an error reply for that call.
function testBot(world = memoryWorld(), rounds = memoryRounds(world).rounds, fail: (method: string) => object | undefined = () => undefined) {
  const photos = { entry: (id: string) => world.entries[id], get: async () => undefined, setFileId: async () => {}, clearFileId: async () => {} };
  const bot = createBot('123:test', world.players, rounds, world.cache, photoSender(photos), 'https://game.example');
  bot.botInfo = { id: 1, is_bot: true, first_name: 'Night Game', username: 'night_game_bot' } as typeof bot.botInfo;
  let calls: { method: string; payload: unknown }[] = [];
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload });
    return (fail(method) ?? { ok: true, result: true }) as never;
  });
  return async (from: number, text: string, date = Math.floor(Date.now() / 1000)) => {
    calls = [];
    const command = text.startsWith('/') ? [{ type: 'bot_command' as const, offset: 0, length: text.split(' ')[0].length }] : undefined;
    const chat = { id: from, type: 'private' as const, first_name: 'Ana' };
    const user = { id: from, is_bot: false, first_name: 'Ana', last_name: 'Lim', username: 'ana_l' };
    const data = text === '[Show my code]' ? 'code' : text.slice(1, -1);
    await bot.handleUpdate(
      text.startsWith('[')
        ? { update_id: 1, callback_query: { id: 'cb1', from: user, chat_instance: 'c', data, message: { message_id: 1, date, chat, text: 'Joined' } } }
        : { update_id: 1, message: { message_id: 1, date, chat, from: user, text, entities: command } },
    );
    return calls;
  };
}

const reply = (chat_id: number, text: string, reply_markup?: unknown) => [{ method: 'sendMessage', payload: reply_markup ? { chat_id, text, reply_markup } : { chat_id, text } }];
const answered = { method: 'answerCallbackQuery', payload: { callback_query_id: 'cb1' } };
const KEYBOARD = { keyboard: [[{ text: '💀 Show my code' }]], is_persistent: true, resize_keyboard: true };
const isThisYou = (chatId: number, name: string, id: string) =>
  reply(chatId, `🕶 Is this you?\n${name}`, { inline_keyboard: [[{ text: 'Yes', callback_data: `yes:${id}` }, { text: 'No', callback_data: 'no' }]] });

it('/start replies with the Join prompt, word for word, and writes nothing', async () => {
  const world = memoryWorld(['John Doe']);
  const send = testBot(world);
  expect(await send(42, '/start')).toEqual(reply(42, JOIN_PROMPT));
  expect(world.docs.size).toBe(0);
});

it('type a name → Is this you? → No → Said no; type again → Yes → Joined with Show my code; the account is on the Roster', async () => {
  const world = memoryWorld(['John Doe', 'Ana Lim']);
  const send = testBot(world);
  expect(await send(42, '  ana ')).toEqual(isThisYou(42, 'Ana Lim', 'e2'));
  expect(await send(42, '[no]')).toEqual([answered, ...reply(42, '🕶 Then give me your name again, the way you signed up. Not on my list? See HQ.')]);
  expect(await send(42, 'lim')).toEqual(isThisYou(42, 'Ana Lim', 'e2'));
  expect(await send(42, '[yes:e2]')).toEqual([answered, ...reply(42, JOINED('Ana Lim'), { inline_keyboard: [[{ text: 'Show my code', callback_data: 'code' }]] })]);
  expect(world.docs.get('42')).toMatchObject({ chatId: 42, entryId: 'e2', name: 'Ana Lim', telegramName: 'Ana Lim', username: 'ana_l', onRoster: true });
  expect(world.entries.e2.claimedBy).toBe('42');
  // On the Roster: /start and typed text get no reply.
  expect(await send(42, '/start')).toEqual([]);
  expect(await send(42, 'John')).toEqual([]);
});

it('several matches → Which one is you? with one pick: button each; a button → Is this you?', async () => {
  const send = testBot(memoryWorld(['John Doe', 'John Cena', 'Ana Lim']));
  expect(await send(42, 'john')).toEqual(
    reply(42, '🕶 A few files match. Which one is you?', {
      inline_keyboard: [[{ text: 'John Cena', callback_data: 'pick:e2' }], [{ text: 'John Doe', callback_data: 'pick:e1' }]],
    }),
  );
  expect(await send(42, '[pick:e1]')).toEqual([answered, ...isThisYou(42, 'John Doe', 'e1')]);
  expect(await send(42, '[pick:gone]')).toEqual([answered, ...reply(42, '🕶 Nobody by that name on my list. Try again the way you signed up, or see HQ.')]);
});

it('a join button from an account on the Roster → Already on the Roster, with its name', async () => {
  const world = memoryWorld(['John Doe', 'Ana Lim']);
  const send = testBot(world);
  await send(42, '[yes:e2]');
  const already = [answered, ...reply(42, "🕶 You're already on the books as Ana Lim. If that's wrong, see HQ.")];
  for (const button of ['[yes:e1]', '[pick:e1]', '[no]']) expect(await send(42, button)).toEqual(already);
  expect(world.entries.e1.claimedBy).toBeNull();
});

it('only claimed matches → Already claimed and each is flagged; a claimed entry\'s Yes is refused and flagged; too many and none', async () => {
  const world = memoryWorld(['John Doe', 'John Cena', ...Array.from({ length: 9 }, (_, i) => `Kid${i} Smith`)]);
  const send = testBot(world);
  await send(1, '[yes:e1]');
  await send(2, '[yes:e2]');
  const claimed = reply(42, "🕶 Someone already holds that file. See HQ and they'll sort it out.");
  expect(await send(42, 'john')).toEqual(claimed);
  expect(world.entries.e1.claimFlags).toEqual([{ at: 1, telegramName: 'Ana Lim', username: 'ana_l' }]);
  expect(world.entries.e2.claimFlags).toHaveLength(1);
  expect(await send(42, '[yes:e1]')).toEqual([answered, ...claimed]);
  expect(world.entries.e1.claimFlags).toHaveLength(2);
  expect(world.entries.e1.claimedBy).toBe('1');
  expect(await send(42, 'smith')).toEqual(reply(42, '🕶 Too many files match that. Give me more of your name.'));
  expect(await send(42, 'jo')).toEqual(reply(42, '🕶 Too many files match that. Give me more of your name.'));
  expect(await send(42, 'zed')).toEqual(reply(42, '🕶 Nobody by that name on my list. Try again the way you signed up, or see HQ.'));
  expect(world.entries.e1.claimFlags).toHaveLength(2); // "jo" flagged nothing
});

it('Show my code before any Round answers the button and refuses with the Roster name, with the keyboard; /code and the keyboard tap do the same', async () => {
  const world = memoryWorld(['Ana L']);
  const send = testBot(world, memoryRounds(world).rounds);
  await send(42, '[yes:e1]');
  const noRound = "🕶 No Round is running. You're on the books as Ana L.";
  expect(await send(42, '[Show my code]')).toEqual([answered, ...reply(42, noRound, KEYBOARD)]);
  expect(await send(42, '/code')).toEqual(reply(42, noRound, KEYBOARD));
  expect(await send(42, '💀 Show my code')).toEqual(reply(42, noRound, KEYBOARD));
});

it('Show my code in play mints a code with a 22-character base64url token and sends nothing directly (the queue sends the photo)', async () => {
  const world = memoryWorld(['Ana L']);
  const state = {
    config: { currentRoundId: 'r1' },
    round: { mode: 'Deathmatch', state: 'In play', ring: ['1', '42'] } as Game['round'],
    participants: {},
  };
  const { outcomes, rounds } = memoryRounds(world, state);
  const send = testBot(world, rounds);
  await send(42, '[yes:e1]');
  expect(await send(42, '/code')).toEqual([]);
  expect(await send(42, '[Show my code]')).toEqual([answered]);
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

it('the keyboard tap in play mints a code as /code does; one more than 2 minutes old mints nothing and gets no reply', async () => {
  const world = memoryWorld(['Ana L']);
  const state = {
    config: { currentRoundId: 'r1' },
    round: { mode: 'Deathmatch', state: 'In play', ring: ['1', '42'] } as Game['round'],
    participants: {},
  };
  const { outcomes, rounds } = memoryRounds(world, state);
  const send = testBot(world, rounds);
  await send(42, '[yes:e1]');
  expect(await send(42, '💀 Show my code')).toEqual([]);
  const token = 'code' in outcomes[0] ? outcomes[0].code!.token : '';
  expect(outcomes[0]).toMatchObject({ code: { owner: '42', hitman: '1', round: 'r1', state: 'live' }, messages: [{ qr: `https://t.me/night_game_bot?start=${token}` }] });
  const now = Math.floor(Date.now() / 1000);
  expect(await send(42, '💀 Show my code', now - 121)).toEqual([]);
  expect(outcomes).toHaveLength(1);
});

it("/code from a Telegram player whose Hitman is on the Portal carries the Portal link", async () => {
  const world = memoryWorld(['Ana L']);
  world.docs.set('web-e9', { chatId: null, entryId: 'e9', name: 'Wes P', telegramName: 'Portal', username: null, onRoster: true, joinedAt: Timestamp.now() });
  const round = { mode: 'Deathmatch', state: 'In play', ring: ['web-e9', '42'] } as Game['round'];
  const { outcomes, rounds } = memoryRounds(world, { config: { currentRoundId: 'r1' }, round, participants: {} });
  const send = testBot(world, rounds);
  await send(42, '[yes:e1]');
  expect(await send(42, '/code')).toEqual([]);
  const token = 'code' in outcomes[0] ? outcomes[0].code!.token : '';
  expect(outcomes[0]).toMatchObject({ code: { hitman: 'web-e9' }, messages: [{ chatId: 42, qr: `https://game.example/play#scan=${token}` }] });
});

it('the keyboard label from an account not on the Roster is not a name search: no reply', async () => {
  const world = memoryWorld(['Ana L']);
  const { outcomes, rounds } = memoryRounds(world);
  expect(await testBot(world, rounds)(7, '💀 Show my code')).toEqual([]);
  expect(outcomes).toEqual([{ refusal: '' }]); // handled as Show my code, which is not offered off the Roster
});

it('/start <token> is a scan from anyone: the code is looked up by the token, the tap time is the message date, nothing is sent directly', async () => {
  const world = memoryWorld();
  world.docs.set('2', { chatId: 2, entryId: 'e9', name: 'Ben K', telegramName: 'Ben', username: null, onRoster: true, joinedAt: Timestamp.now() });
  const code = { token: 'T'.repeat(22), owner: '2', hitman: '42', round: 'r1', mintedAt: 0, state: 'live' as const };
  const { outcomes, rounds } = memoryRounds(world, { config: { currentRoundId: 'r1' }, participants: {}, code });
  const send = testBot(world, rounds);
  expect(await send(42, `/start ${code.token}`, 0)).toEqual([]); // the update's date is 0: long before now
  expect(outcomes[0]).toMatchObject({ refusal: 'Scan arrived late', messages: [{ chatId: 42 }, { chatId: 2 }] });
  expect(await send(42, '/start garbage', 0)).toEqual([]);
  expect(outcomes[1]).toEqual({ refusal: 'Code expired or used', messages: [{ playerId: '42', roundId: 'r1', chatId: 42, text: '❌ That code is dead. Have your target show a fresh one.' }] });
});

it('/start join_<id> claims at once with no Is this you?; a second account → Already claimed and a flag; on the Roster → Already on the Roster; a bad ID → Bad join link', async () => {
  const world = memoryWorld(['John Doe', 'Ana Lim']);
  const { outcomes, rounds } = memoryRounds(world);
  const send = testBot(world, rounds);
  expect(await send(42, '/start join_e2')).toEqual(reply(42, JOINED('Ana Lim'), { inline_keyboard: [[{ text: 'Show my code', callback_data: 'code' }]] }));
  expect(world.entries.e2.claimedBy).toBe('42');
  expect(await send(7, '/start join_e2')).toEqual(reply(7, "🕶 Someone already holds that file. See HQ and they'll sort it out."));
  expect(world.entries.e2.claimFlags).toEqual([{ at: 1, telegramName: 'Ana Lim', username: 'ana_l' }]);
  expect(await send(42, '/start join_e1')).toEqual(reply(42, "🕶 You're already on the books as Ana Lim. If that's wrong, see HQ."));
  expect(world.entries.e1.claimedBy).toBeNull();
  const bad = reply(7, '🕶 That link is no good. Type your name instead.');
  for (const payload of ['join_nonsense', 'join_', 'join_a/b']) expect(await send(7, `/start ${payload}`)).toEqual(bad);
  expect(outcomes).toEqual([]); // never a scan
});

it('Is this you? goes as the candidate\'s photo with [Yes] [No] when the entry has one, as text when not; Joined carries the player\'s own photo and [Show my code]', async () => {
  const world = memoryWorld(['John Doe', 'Ana Lim']);
  Object.assign(world.entries.e2, { photoAt: 1, photoFileId: 'ana' });
  const send = testBot(world);
  const yesNo = { inline_keyboard: [[{ text: 'Yes', callback_data: 'yes:e2' }, { text: 'No', callback_data: 'no' }]] };
  expect(await send(42, 'ana')).toEqual([
    { method: 'sendPhoto', payload: { chat_id: 42, photo: 'ana', caption: '🕶 Is this you?\nAna Lim', protect_content: true, reply_markup: yesNo } },
  ]);
  expect(await send(42, 'john')).toEqual(isThisYou(42, 'John Doe', 'e1'));
  const showMyCode = { inline_keyboard: [[{ text: 'Show my code', callback_data: 'code' }]] };
  expect(await send(42, '[yes:e2]')).toEqual([
    answered,
    { method: 'sendPhoto', payload: { chat_id: 42, photo: 'ana', caption: JOINED('Ana Lim'), protect_content: true, reply_markup: showMyCode } },
  ]);
});

it('a stale pick: button for an entry claimed since → Already claimed and a flag, no photo', async () => {
  const world = memoryWorld(['John Doe']);
  Object.assign(world.entries.e1, { photoAt: 1, photoFileId: 'john' });
  const send = testBot(world);
  await send(1, '[yes:e1]');
  expect(await send(42, '[pick:e1]')).toEqual([answered, ...reply(42, "🕶 Someone already holds that file. See HQ and they'll sort it out.")]);
  expect(world.entries.e1.claimFlags).toEqual([{ at: 1, telegramName: 'Ana Lim', username: 'ana_l' }]);
});

it('a photo reply that fails with other than 403 sends its text once: Is this you? and Joined still arrive', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const world = memoryWorld(['Ana Lim']);
  Object.assign(world.entries.e1, { photoAt: 1, photoFileId: 'ana' });
  const send = testBot(world, undefined, (method) => (method === 'sendPhoto' ? { ok: false, error_code: 500, description: 'Internal Server Error' } : undefined));
  const [photo, ...asked] = await send(42, 'ana');
  expect(photo.method).toBe('sendPhoto');
  expect(asked).toEqual(isThisYou(42, 'Ana Lim', 'e1'));
  const [, joinedPhoto, ...joined] = await send(42, '[yes:e1]');
  expect(joinedPhoto.method).toBe('sendPhoto');
  expect(joined).toEqual(reply(42, JOINED('Ana Lim'), { inline_keyboard: [[{ text: 'Show my code', callback_data: 'code' }]] }));
  vi.restoreAllMocks();
});

it('a scan or a code request whose command fails gets "Try again"; the log holds the reason only', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const rounds = { runCommand: async () => Promise.reject(new Error('14 UNAVAILABLE')) } as unknown as Rounds;
  const send = testBot(memoryWorld(), rounds);
  const failed = reply(42, "🕶 That didn't go through, 47. Try again.", KEYBOARD);
  expect(await send(42, `/start ${'T'.repeat(22)}`)).toEqual(failed);
  expect(await send(42, '/code')).toEqual(failed);
  expect(await send(42, '💀 Show my code')).toEqual(failed);
  expect(await send(42, '[Show my code]')).toEqual([answered, ...failed]);
  expect(log.mock.calls).toEqual(Array(4).fill(['Scan or code request failed:', '14 UNAVAILABLE']));
  log.mockRestore();
});

it('a button still works when answerCallbackQuery fails; no log holds a name or the token', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const world = memoryWorld(['Ana Lim']);
  Object.assign(world.entries.e1, { photoAt: 1, photoFileId: 'ana' });
  const tooOld = { ok: false, error_code: 400, description: 'Bad Request: query is too old' };
  const send = testBot(world, undefined, (method) =>
    method === 'answerCallbackQuery' ? tooOld : method === 'sendPhoto' ? { ok: false, error_code: 500, description: 'Internal Server Error' } : undefined,
  );
  expect((await send(42, '[yes:e1]')).map((c) => c.method)).toEqual(['answerCallbackQuery', 'sendPhoto', 'sendMessage']);
  expect(world.entries.e1.claimedBy).toBe('42');
  expect(await send(42, '[Show my code]')).toEqual([answered, ...reply(42, "🕶 No Round is running. You're on the books as Ana Lim.", KEYBOARD)]);
  const logged = inspect(log.mock.calls, { depth: 10 });
  expect(logged).toContain('query is too old');
  expect(logged).not.toMatch(/Ana Lim|123:test/);
  log.mockRestore();
});
