import { CLICKS_PER_S, crackleSamples } from '../../noise/crackle';
import { crackleLevel, QUIET_M, TRACK_LEVEL } from './index';

// A seeded random, so the loop is the same every run.
function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

test('the crackle loop has about CLICKS_PER_S clicks a second, peaking at 0.8', () => {
  const rate = 8000;
  const { starts, samples } = crackleSamples(rate, seeded(1));
  const seconds = samples.length / rate;
  expect(starts.length / seconds).toBeGreaterThan(CLICKS_PER_S * 0.7);
  expect(starts.length / seconds).toBeLessThan(CLICKS_PER_S * 1.3);
  expect(Math.max(...samples.map(Math.abs))).toBeCloseTo(0.8);
});

test('the crackle is uniform through the woods, lowered on the track, silent near Darkest Point', () => {
  expect(crackleLevel(50, 0)).toBe(1);
  expect(crackleLevel(null, 0)).toBe(1);
  expect(crackleLevel(50, 1)).toBeCloseTo(TRACK_LEVEL);
  expect(crackleLevel(50, 0.5)).toBeCloseTo((1 + TRACK_LEVEL) / 2);
  expect(crackleLevel(QUIET_M - 0.1, 0)).toBe(0);
  expect(crackleLevel(QUIET_M - 0.1, 1)).toBe(0);
  expect(crackleLevel(QUIET_M, 0)).toBe(1);
});
