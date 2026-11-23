import { bedSamples, copyLevel, loopWeights, swellResponse } from './brownBed';

// A repeatable random source.
const seeded = () => {
  let x = 12345;
  return () => {
    x = (x * 16807) % 2147483647;
    return x / 2147483647;
  };
};

test('a copy rises for its hold, then dies away', () => {
  expect(copyLevel(0)).toBe(0);
  expect(copyLevel(0.25)).toBeCloseTo(0.25 / 3);
  expect(copyLevel(1.75)).toBeCloseTo((0.25 / 3) * 0.5);
  expect(copyLevel(3.25)).toBeCloseTo(0);
  expect(copyLevel(10)).toBe(0);
});

test('the weights hold every copy, by place in the loop', () => {
  const weights = loopWeights();
  expect(weights).toHaveLength(16);
  let sum = 0;
  for (let i = 0; i < 26; i++) sum += copyLevel((i + 0.5) * 0.125);
  expect(weights.reduce((a, b) => a + b)).toBeCloseTo(sum);
});

test('the overlap softens the swell and delays it', () => {
  const { depth, lagS } = swellResponse();
  expect(depth).toBeGreaterThan(0.7);
  expect(depth).toBeLessThan(1);
  expect(lagS).toBeGreaterThan(0.8);
  expect(lagS).toBeLessThan(1.4);
});

test.each([44100, 48000])('the bed is a whole number of steps at %i Hz, and in range', (rate) => {
  const bed = bedSamples(rate, seeded());
  expect(bed.length % 16).toBe(0);
  expect(Math.abs(bed.length - 2 * rate)).toBeLessThanOrEqual(8);
  expect(bed.every(Number.isFinite)).toBe(true);
  expect(Math.max(...bed.subarray(0, 4000).map(Math.abs))).toBeGreaterThan(0);
});

test('the bed flutters: it nearly repeats every step', () => {
  const bed = bedSamples(8000, seeded());
  const step = bed.length / 16;
  const correlation = (lag: number) => {
    let ab = 0;
    let aa = 0;
    for (let i = 0; i < bed.length; i++) {
      ab += bed[i] * bed[(i + lag) % bed.length];
      aa += bed[i] * bed[i];
    }
    return ab / aa;
  };
  expect(correlation(step)).toBeGreaterThan(correlation(Math.round(step * 1.5)));
});
