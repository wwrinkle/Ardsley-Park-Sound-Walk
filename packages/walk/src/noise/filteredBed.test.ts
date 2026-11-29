import { bedNote } from './filteredBed';

test('each note takes its level and brightness as the note starts', () => {
  const second = bedNote(1);
  expect(bedNote(0).gain).toBeCloseTo(0.1);
  expect(bedNote(0).cutoff).toBeCloseTo(850);
  expect(second.gain).toBeCloseTo(0.15 - 0.1 * (0.5 + 0.5 * Math.sin(2 * Math.PI * (4 / 2.5))));
  expect(second.cutoff).toBeCloseTo(700 + 300 * (0.5 + 0.5 * Math.sin(2 * Math.PI * (4 / 1.5))));
});

test('levels and cutoffs stay in range', () => {
  for (let k = 0; k < 60; k++) {
    const { gain, cutoff } = bedNote(k);
    expect(gain).toBeGreaterThanOrEqual(0.05 - 1e-9);
    expect(gain).toBeLessThanOrEqual(0.15 + 1e-9);
    expect(cutoff).toBeGreaterThanOrEqual(700 - 1e-9);
    expect(cutoff).toBeLessThanOrEqual(1000 + 1e-9);
  }
});
