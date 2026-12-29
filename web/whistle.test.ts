import { expect, it } from 'vitest';
import { whistleReminder } from './whistle.ts';

it('the whistle reminder counts the Portal players, and is empty when there are none', () => {
  expect(whistleReminder(0)).toBe('');
  expect(whistleReminder(1)).toBe("1 Portal player won't be buzzed: whistle");
  expect(whistleReminder(6)).toBe("6 Portal players won't be buzzed: whistle");
});
