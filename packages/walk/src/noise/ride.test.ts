import { rideSamples } from './ride';

test('the ride is finite, at its level, and dies away', () => {
  for (const rate of [44100, 48000]) {
    const ride = rideSamples(rate);
    expect(ride.every(Number.isFinite)).toBe(true);
    const rms = Math.sqrt(ride.reduce((sum, v) => sum + v * v, 0) / ride.length);
    expect(rms).toBeCloseTo(0.07, 5);
    const tail = ride.subarray(ride.length - Math.round(0.01 * rate));
    expect(Math.max(...tail.map(Math.abs))).toBeLessThan(0.01);
  }
});
