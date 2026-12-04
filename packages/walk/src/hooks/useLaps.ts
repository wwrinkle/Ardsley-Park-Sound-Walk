// The walker's laps around each lap point (trackLaps in packages/core/src/laps.ts), stepped on with every position.
// `insideZones` is useZoneLevels' `inside`, so a zone's lap points see the same zone edges as its levels.
import { useState } from 'react';
import {
  trackLaps,
  type DistancePoint,
  type LapCount,
  type LapState,
  type LngLat,
} from '@ardsley-park-sound-walk/core';

type Tracked = {
  position: LngLat | null;
  points: DistancePoint[];
  state: ReadonlyMap<string, LapState>;
  counts: LapCount[];
};

export function useLaps(position: LngLat | null, points: DistancePoint[], insideZones: ReadonlySet<string>) {
  const [tracked, setTracked] = useState<Tracked>({ position: null, points, state: new Map(), counts: [] });
  if (tracked.position === position && tracked.points === points) return tracked.counts;
  // A new position: step the counts on from the last one (React's pattern for state that follows a changing input).
  const next = position
    ? trackLaps(position, points, insideZones, tracked.state)
    : { counts: tracked.counts, state: tracked.state };
  setTracked({ position, points, ...next });
  return next.counts;
}
