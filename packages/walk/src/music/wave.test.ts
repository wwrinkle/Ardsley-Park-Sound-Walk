import { wave } from './wave';

test('a wave starts in the middle, rising, and runs from 0 to 1 over its period', () => {
  expect(wave(0, 4)).toBeCloseTo(0.5);
  expect(wave(1, 4)).toBeCloseTo(1);
  expect(wave(2, 4)).toBeCloseTo(0.5);
  expect(wave(3, 4)).toBeCloseTo(0);
  expect(wave(4, 4)).toBeCloseTo(0.5);
});
