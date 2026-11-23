import { hatLevelDb, hatSamples } from './hats';

const seeded = () => {
  let x = 4242;
  return () => {
    x = (x * 16807) % 2147483647;
    return x / 2147483647;
  };
};
const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

test('the envelope follows its points', () => {
  expect(hatLevelDb('closed', 0)).toBe(0);
  expect(hatLevelDb('closed', 5)).toBeCloseTo(-2);
  expect(hatLevelDb('open', 400)).toBeCloseTo(-41);
  expect(hatLevelDb('open', 1000)).toBe(-60);
});

test.each([
  ['closed', 0.0984, 0.117],
  ['open', 0.1574, 0.437],
] as const)('%s hat has its length and level', (kind, level, seconds) => {
  const hat = hatSamples(kind, 44100, seeded());
  expect(hat.length).toBe(Math.round(seconds * 44100));
  expect(rms(hat)).toBeCloseTo(level, 4);
});

test('a hat dies away', () => {
  const hat = hatSamples('open', 44100, seeded());
  expect(rms(hat.subarray(0, 4000))).toBeGreaterThan(rms(hat.subarray(hat.length - 1000)) * 20);
});
