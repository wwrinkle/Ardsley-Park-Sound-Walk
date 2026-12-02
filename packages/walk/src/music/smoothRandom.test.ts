import { smoothRandom } from './smoothRandom';

test('smoothRandom stays from 0 to 1 and meets itself at the whole numbers', () => {
  for (let t = 0; t < 20; t += 0.05) {
    expect(smoothRandom(t)).toBeGreaterThanOrEqual(0);
    expect(smoothRandom(t)).toBeLessThan(1);
  }
  expect(smoothRandom(3 - 1e-9)).toBeCloseTo(smoothRandom(3), 6);
  expect(smoothRandom(-2.5)).toBeGreaterThanOrEqual(0);
});
