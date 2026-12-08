import { expect, it } from 'vitest';
import { fitSize } from './photo.ts';

it('fits a phone photo to 800 pixels on its longest side and leaves a small one alone', () => {
  expect(fitSize(4032, 3024)).toEqual({ width: 800, height: 600 });
  expect(fitSize(3024, 4032)).toEqual({ width: 600, height: 800 });
  expect(fitSize(640, 480)).toEqual({ width: 640, height: 480 });
});
