import { expect, it } from 'vitest';
import { createBot } from './bot.ts';

// Runs updates through the real handlers; outgoing API calls are captured instead of sent to Telegram.
async function send(text: string) {
  const bot = createBot('123:test');
  bot.botInfo = { id: 1, is_bot: true, first_name: 'Night Game', username: 'night_game_bot' } as typeof bot.botInfo;
  const calls: { method: string; payload: unknown }[] = [];
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload });
    return { ok: true, result: true } as never;
  });
  const command = text.startsWith('/') ? [{ type: 'bot_command' as const, offset: 0, length: text.split(' ')[0].length }] : undefined;
  await bot.handleUpdate({
    update_id: 1,
    message: {
      message_id: 1,
      date: 0,
      chat: { id: 42, type: 'private', first_name: 'Ana' },
      from: { id: 42, is_bot: false, first_name: 'Ana' },
      text,
      entities: command,
    },
  });
  return calls;
}

it('/start replies with the Join prompt, word for word', async () => {
  expect(await send('/start')).toEqual([
    {
      method: 'sendMessage',
      payload: {
        chat_id: 42,
        text: '🕶 The agency has been expecting you.\nWhat do they call you around camp? First name and surname initial, like "Sarah T".',
      },
    },
  ]);
});

it('/start with a payload and typed text get no reply yet', async () => {
  expect(await send('/start abc123')).toEqual([]);
  expect(await send('Sarah T')).toEqual([]);
});
