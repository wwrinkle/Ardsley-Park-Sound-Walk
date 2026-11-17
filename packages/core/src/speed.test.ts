import type { Fix } from './position';
import { NO_SPEED, trackSpeed, type SpeedState } from './speed';

const fix = (at: number, speedMs: number | null): Fix => ({
  position: [-75.151, 40.126],
  accuracyMeters: 5,
  speedMs,
  at,
});

const run = (fixes: Fix[], state: SpeedState = NO_SPEED) => fixes.reduce((s, f) => trackSpeed(f, s), state);

describe('trackSpeed', () => {
  it('starts with no average', () => {
    expect(NO_SPEED.avgSpeedMs).toBeNull();
    expect(run([fix(0, null)]).avgSpeedMs).toBeNull();
  });

  it('averages the fixes within the window', () => {
    expect(run([fix(0, 1), fix(1000, 2), fix(2000, 3)]).avgSpeedMs).toBeCloseTo(2);
  });

  it('drops fixes older than the window', () => {
    const state = run([fix(0, 10), fix(1000, 1), fix(5000, 1)]);
    expect(state.samples.map((s) => s.at)).toEqual([1000, 5000]);
    expect(state.avgSpeedMs).toBeCloseTo(1);
  });

  it('skips fixes without a speed, but lets them move the window on', () => {
    const state = run([fix(0, 2), fix(1000, null), fix(6000, null)]);
    expect(state.samples).toEqual([]);
    expect(state.avgSpeedMs).toBeNull();
    expect(run([fix(0, 2), fix(1000, null)]).avgSpeedMs).toBeCloseTo(2);
  });

  it('ignores a fix older than the newest sample', () => {
    const state = run([fix(0, 1), fix(2000, 1)]);
    expect(trackSpeed(fix(1000, 9), state)).toBe(state);
  });

  it('steadies a noisy walk', () => {
    const noisy = [1.0, 1.9, 1.1, 1.8, 1.2, 1.7, 1.3, 1.6];
    const state = run(noisy.map((v, i) => fix(i * 1000, v)));
    expect(state.avgSpeedMs).toBeCloseTo((1.8 + 1.2 + 1.7 + 1.3 + 1.6) / 5);
  });
});
