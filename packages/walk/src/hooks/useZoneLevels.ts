// The zones playing at the walker's position, with a dead band at each edge for GPS (trackZoneLevels in
// packages/core/src/zones.ts). The pin is exact, so it gets none: moving it across an edge switches the zone right there.
// Also returns the ids of the zones the walker is in, with the same dead band (for lap counting).
import { useState } from 'react';
import { trackZoneLevels, type LngLat, type Zone } from '@ardsley-park-sound-walk/core';
import type { PositionSource } from '../values/walkValues';

// About the wander of a phone's GPS standing still in the open.
export const GPS_HYSTERESIS_M = 4;

type Tracked = {
  position: LngLat | null;
  zones: Zone[];
  source: PositionSource;
  inside: ReadonlySet<string>;
  levels: { zone: Zone; level: number }[];
};

export function useZoneLevels(position: LngLat | null, zones: Zone[], source: PositionSource) {
  const [tracked, setTracked] = useState<Tracked>({ position: null, zones, source, inside: new Set(), levels: [] });
  if (tracked.position === position && tracked.zones === zones && tracked.source === source) return tracked;
  // A new position: step the tracker on from the last one (React's pattern for state that follows a changing input).
  const next = position
    ? trackZoneLevels(position, zones, tracked.inside, source === 'gps' ? GPS_HYSTERESIS_M : 0)
    : { levels: [], inside: tracked.inside };
  setTracked({ position, zones, source, ...next });
  return next;
}
