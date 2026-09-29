// The current weather at the walker (packages/core/src/weather.ts): Open-Meteo's estimate at the position, plus the
// nearest weather station's observed precipitation. It refetches when the position changes and the last reading is
// stale, not on a timer: plain timers freeze on Android with the screen locked, but position updates keep coming. A
// failed fetch (offline, say) keeps the last reading; the walk never waits on the weather.
import { useEffect, useRef, useState } from 'react';
import { distanceMeters, fetchWeather, type LngLat, type Weather } from '@sound-walk/core';

// The National Weather Service station nearest Ardsley Park: Northeast Philadelphia Airport, about 13 km east.
// Found with https://api.weather.gov/points/40.1266,-75.1503/stations.
export const WEATHER_STATION = 'KPNE';

// Open-Meteo updates every 15 minutes; the station reports hourly, plus extra reports when the weather changes.
const MAX_AGE_MS = 10 * 60 * 1000;
const RETRY_MS = 60 * 1000;
// The estimate is on a ~3 km grid.
const MAX_MOVE_M = 1500;

export function useWeather(position: LngLat | null): { weather: Weather | null; error: string | null } {
  const [weather, setWeather] = useState<Weather | null>(null);
  const [error, setError] = useState<string | null>(null);
  const last = useRef<{ at: number; position: LngLat; ok: boolean } | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    []
  );

  useEffect(() => {
    if (!position || inFlight.current) return;
    const prev = last.current;
    const stale =
      !prev ||
      Date.now() - prev.at > (prev.ok ? MAX_AGE_MS : RETRY_MS) ||
      distanceMeters(prev.position, position) > MAX_MOVE_M;
    if (!stale) return;
    inFlight.current = true;
    fetchWeather(position, WEATHER_STATION)
      .then((w) => {
        last.current = { at: Date.now(), position, ok: true };
        console.log('[walker] weather', JSON.stringify(w));
        if (mounted.current) {
          setWeather(w);
          setError(null);
        }
      })
      .catch((err) => {
        last.current = { at: Date.now(), position, ok: false };
        console.warn('[walker] weather failed', err);
        if (mounted.current) setError(String((err as Error)?.message ?? err));
      })
      .finally(() => {
        inFlight.current = false;
      });
  }, [position]);

  return { weather, error };
}
