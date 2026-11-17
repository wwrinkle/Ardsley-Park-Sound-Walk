// The walker's average speed over the last few seconds of GPS fixes. A fix's own speed is instantaneous (the phone
// measures it from the satellite signal's Doppler shift) and wanders by about half a meter per second at walking
// pace, so a pattern that switches on speed would flip back and forth near its threshold. The average steadies it.
import type { Fix } from './position';

export const AVG_SPEED_WINDOW_MS = 5000;

// A fix's time and speed. Fixes without a speed aren't kept.
export type SpeedSample = { at: number; speedMs: number };

export type SpeedState = {
  // The samples within the window, oldest first.
  samples: readonly SpeedSample[];
  // Their mean, or null when there are none.
  avgSpeedMs: number | null;
};

export const NO_SPEED: SpeedState = { samples: [], avgSpeedMs: null };

// Steps the average on with a new fix. The window ends at the newest fix's time, not the clock's, so a gap in fixes
// keeps the last average rather than emptying it. A fix older than the newest sample is ignored.
export function trackSpeed(fix: Fix, state: SpeedState, windowMs = AVG_SPEED_WINDOW_MS): SpeedState {
  const newest = state.samples[state.samples.length - 1];
  if (newest && fix.at < newest.at) return state;
  const end = Math.max(fix.at, newest?.at ?? -Infinity);
  const samples = state.samples.filter((s) => s.at > end - windowMs);
  if (fix.speedMs !== null) samples.push({ at: fix.at, speedMs: fix.speedMs });
  const avgSpeedMs = samples.length ? samples.reduce((sum, s) => sum + s.speedMs, 0) / samples.length : null;
  return { samples, avgSpeedMs };
}
