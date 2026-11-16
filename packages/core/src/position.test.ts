import { shouldUseFix, type Fix } from './position';

const fix = (accuracyMeters: number | null, at: number): Fix => ({
  position: [-75.151, 40.126],
  accuracyMeters,
  speedMs: null,
  at,
});

describe('shouldUseFix', () => {
  it('uses the first fix, however poor', () => {
    expect(shouldUseFix(fix(80, 0), null)).toBe(true);
  });

  it('uses good fixes and fixes with no accuracy', () => {
    expect(shouldUseFix(fix(5, 1000), fix(5, 0))).toBe(true);
    expect(shouldUseFix(fix(null, 1000), fix(5, 0))).toBe(true);
  });

  it('skips a poor fix while a good one is recent, then uses it', () => {
    expect(shouldUseFix(fix(60, 5000), fix(5, 0))).toBe(false);
    expect(shouldUseFix(fix(60, 20_000), fix(5, 0))).toBe(true);
  });

  it('uses a poor fix that is no worse than the current one', () => {
    expect(shouldUseFix(fix(40, 1000), fix(50, 0))).toBe(true);
  });

  it('skips fixes older than the current one', () => {
    expect(shouldUseFix(fix(5, 0), fix(5, 1000))).toBe(false);
  });
});
