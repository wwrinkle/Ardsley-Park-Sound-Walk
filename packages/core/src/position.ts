// Which GPS fixes the walker uses. A fix's accuracy is the radius, in meters, the true position is likely within.
// Under trees or beside buildings a phone reports fixes tens of meters off; using them would throw the walker in and
// out of zones. Poor fixes are skipped while a good one is recent, and used once it isn't, so the position never
// freezes.
import type { LngLat } from './geo';

export type Fix = {
  position: LngLat;
  // Meters, or null when the platform doesn't say.
  accuracyMeters: number | null;
  // Meters per second, or null when the platform doesn't say (iOS reports a negative speed for that).
  speedMs: number | null;
  // Milliseconds since the epoch.
  at: number;
};

export const GOOD_FIX_ACCURACY_M = 25;
export const GOOD_FIX_MAX_AGE_MS = 15_000;

// Whether to move the walker to `next`, given the fix in use now (null before the first).
export function shouldUseFix(next: Fix, current: Fix | null): boolean {
  if (!current) return true;
  if (next.at < current.at) return false;
  if (next.accuracyMeters === null || next.accuracyMeters <= GOOD_FIX_ACCURACY_M) return true;
  // A poor fix: use it only once the current one is old, or if it's no worse.
  const currentAccuracy = current.accuracyMeters ?? 0;
  return next.at - current.at > GOOD_FIX_MAX_AGE_MS || next.accuracyMeters <= currentAccuracy;
}
