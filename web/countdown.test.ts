import { expect, it } from 'vitest';
import { mmss, timeLeft } from './countdown.ts';

it('with a browser clock 10 minutes off, the displayed time matches the server countdown', () => {
  const serverNow = 1_000_000_000_000;
  const endsAt = serverNow + 3 * 60_000 + 20_000; // 3:20 left on the server
  for (const skew of [10 * 60_000, -10 * 60_000]) {
    const arrived = serverNow + skew; // the browser's clock when the response arrived
    const offset = serverNow - arrived;
    expect(mmss(timeLeft(endsAt, arrived, offset))).toBe('3:20');
    expect(mmss(timeLeft(endsAt, arrived + 5_000, offset))).toBe('3:15'); // counting down locally
  }
});
