// The walk's state (docs/ARCHITECTURE.md, section 5.1): the live values patterns may act on, the session's overrides
// from the metadata panel, and the effective values (live with the overrides applied), which is what playback reads.
//
// The position is a value like the others: live from GPS, overridden by moving the pin. Reverting it goes back to GPS.
// It is applied first, so the zone levels, distances, laps and weather follow the pin.
import { useCallback, useMemo, useState } from 'react';
import { pointDistances, type DistancePoint, type Fix, type LngLat, type Zone } from '@ardsley-park-sound-walk/core';
import { useAvgSpeed } from './useAvgSpeed';
import { useHeading } from './useHeading';
import { useLaps } from './useLaps';
import { useWeather } from './useWeather';
import { createWeatherService } from '../values/weatherService';
import { useZoneLevels } from './useZoneLevels';
import {
  applyOverrides,
  isEdited,
  liveValues,
  withOverride,
  type Overrides,
  type PositionSource,
  type Value,
  type ValueKey,
  type WalkValues,
} from '../values/walkValues';

export type WalkOptions = {
  // The GPS fix in use, or null (no fix yet, or GPS off: web until "Use my location").
  fix: Fix | null;
  zones: Zone[];
  points: DistancePoint[];
  // The National Weather Service station nearest the walk (fetchWeather in packages/core/src/weather.ts).
  weatherStation: string;
  // Overrides to start the session with. Web starts without GPS, with the pin placed ({ position: [...] }).
  initialOverrides?: Overrides;
};

export type Walk = {
  // What playback reads.
  values: WalkValues;
  live: WalkValues;
  overrides: Overrides;
  // 'pin' while the position is overridden.
  source: PositionSource;
  // Sets a value for the session, or with undefined reverts it to live.
  setOverride: (key: ValueKey, value: Value | undefined) => void;
  revertAll: () => void;
  isEdited: (key: ValueKey) => boolean;
  weatherError: string | null;
};

export function useWalk({ fix, zones, points, weatherStation, initialOverrides }: WalkOptions): Walk {
  const [overrides, setOverrides] = useState<Overrides>(initialOverrides ?? {});
  const moved = isEdited(overrides, 'position');
  const source: PositionSource = moved ? 'pin' : 'gps';
  const position = moved ? (overrides.position as LngLat) : (fix?.position ?? null);

  const { levels, inside } = useZoneLevels(position, zones, source);
  const laps = useLaps(position, points, inside);
  const avgSpeedMs = useAvgSpeed(fix);
  const headingDeg = useHeading(position);
  // One weather service per station; it keeps its reading across renders and remounts (weatherService.ts).
  const weatherService = useMemo(() => createWeatherService(weatherStation), [weatherStation]);
  const { weather, error: weatherError } = useWeather(weatherService, position);

  const live = useMemo(
    () =>
      liveValues({
        position: fix?.position ?? null,
        speedMs: fix?.speedMs ?? null,
        avgSpeedMs,
        headingDeg,
        zones,
        levels,
        distances: position ? pointDistances(position, points) : [],
        points,
        laps,
        weather,
      }),
    [fix, avgSpeedMs, headingDeg, zones, levels, position, points, laps, weather],
  );
  const values = useMemo(() => applyOverrides(live, overrides), [live, overrides]);

  const setOverride = useCallback(
    (key: ValueKey, value: Value | undefined) => setOverrides((current) => withOverride(current, key, value)),
    [],
  );
  // Without GPS the pin stays: there is no live position to go back to.
  const hasFix = fix !== null;
  const revertAll = useCallback(
    () => setOverrides((current) => (hasFix || !isEdited(current, 'position') ? {} : { position: current.position })),
    [hasFix],
  );
  const edited = useCallback((key: ValueKey) => isEdited(overrides, key), [overrides]);

  return { values, live, overrides, source, setOverride, revertAll, isEdited: edited, weatherError };
}
