// The walk's state at the walker's position (docs/ARCHITECTURE.md, section 5.1): the live values patterns may act on,
// the session's overrides from the metadata panel, and the effective values (live with the overrides applied), which
// is what playback reads. The position comes from the app (the walker's usePosition, or the admin's pin).
import { useCallback, useMemo, useState } from 'react';
import { pointDistances, type DistancePoint, type LngLat, type Zone } from '@sound-walk/core';
import type { PositionSource } from './position';
import { useLaps } from './useLaps';
import { useWeather } from './useWeather';
import { useZoneLevels } from './useZoneLevels';
import {
  applyOverrides,
  isEdited,
  liveValues,
  withOverride,
  type Overrides,
  type Value,
  type ValueKey,
  type WalkValues,
} from './values';

export type WalkOptions = {
  position: LngLat | null;
  source: PositionSource;
  zones: Zone[];
  points: DistancePoint[];
  // The National Weather Service station nearest the walk (fetchWeather in packages/core/src/weather.ts).
  weatherStation: string;
};

export type Walk = {
  // What playback reads.
  values: WalkValues;
  live: WalkValues;
  overrides: Overrides;
  // Sets a value for the session, or with undefined reverts it to live.
  setOverride: (key: ValueKey, value: Value | undefined) => void;
  revertAll: () => void;
  isEdited: (key: ValueKey) => boolean;
  weatherError: string | null;
};

export function useWalk({ position, source, zones, points, weatherStation }: WalkOptions): Walk {
  const { levels, inside } = useZoneLevels(position, zones, source);
  const laps = useLaps(position, points, inside);
  const { weather, error: weatherError } = useWeather(position, weatherStation);
  const [overrides, setOverrides] = useState<Overrides>({});

  const live = useMemo(
    () => liveValues(zones, levels, position ? pointDistances(position, points) : [], points, laps, weather),
    [zones, levels, position, points, laps, weather]
  );
  const values = useMemo(() => applyOverrides(live, overrides), [live, overrides]);

  const setOverride = useCallback(
    (key: ValueKey, value: Value | undefined) => setOverrides((current) => withOverride(current, key, value)),
    []
  );
  const revertAll = useCallback(() => setOverrides({}), []);
  const edited = useCallback((key: ValueKey) => isEdited(overrides, key), [overrides]);

  return { values, live, overrides, setOverride, revertAll, isEdited: edited, weatherError };
}
