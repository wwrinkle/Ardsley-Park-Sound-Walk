import { swellBarsAt, swellPosition, swellRate, type Swell } from './swellClock';

const SWELL: Swell = { depth: 0.7, periodBars: 16, phase: 0.25 };

test('the rate swings 1 ± depth over the period, from the phase', () => {
  expect(swellRate(0, SWELL)).toBeCloseTo(1.7);
  expect(swellRate(8, SWELL)).toBeCloseTo(0.3);
  expect(swellRate(4, { depth: 0.7, periodBars: 16 })).toBeCloseTo(1.7);
});

test('the position is the rate summed from bar 0, and comes back to the transport each period', () => {
  expect(swellPosition(0, SWELL)).toBe(0);
  expect(swellPosition(16, SWELL)).toBeCloseTo(16);
  // A numeric sum of the rate agrees.
  let sum = 0;
  const dt = 1 / 1000;
  for (let b = 0; b < 5; b += dt) sum += swellRate(b + dt / 2, SWELL) * dt;
  expect(swellPosition(5, SWELL)).toBeCloseTo(sum, 4);
});

test('swellBarsAt finds the bar for a position', () => {
  for (const bars of [0, 0.3, 3.7, 9, 15.2, 40.1])
    expect(swellBarsAt(swellPosition(bars, SWELL), SWELL)).toBeCloseTo(bars, 9);
});
