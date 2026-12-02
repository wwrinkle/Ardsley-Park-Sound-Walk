import { distanceLevel } from './distanceLevel';

test('full within fullM, silent from silentM or with no distance, falling evenly in dB between', () => {
  expect(distanceLevel(null, 2, 10)).toBe(0);
  expect(distanceLevel(undefined, 2, 10)).toBe(0);
  expect(distanceLevel(10, 2, 10)).toBe(0);
  expect(distanceLevel(2, 2, 10)).toBe(1);
  expect(distanceLevel(0, 2, 10)).toBe(1);
  // Halfway is half the fade: -20 dB of -40.
  expect(distanceLevel(6, 2, 10)).toBeCloseTo(0.1, 5);
  expect(distanceLevel(6, 2, 10, -20)).toBeCloseTo(10 ** (-10 / 20), 5);
});
