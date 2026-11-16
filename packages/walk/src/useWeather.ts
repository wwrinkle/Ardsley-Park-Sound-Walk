// The current weather at the walker (packages/core/src/weather.ts): Open-Meteo's estimate at the position, plus the
// nearest weather station's observed precipitation. It refetches when the position changes and the last reading is
// stale, not on a timer: plain timers freeze on Android with the screen locked, but position updates keep coming. A
// failed fetch (offline, say) keeps the last reading; the walk never waits on the weather. `station` is the National
// Weather Service station nearest the walk.
import { useEffect, useRef, useState } from 'react';
import { distanceMeters, fetchWeather, type LngLat, type Weather } from '@sound-walk/core';

// Open-Meteo updates every 15 minutes; the station reports hourly, plus extra reports when the weather changes.
const MAX_AGE_MS = 10 * 60 * 1000;
const RETRY_MS = 60 * 1000;
// The estimate is on a ~3 km grid.
const MAX_MOVE_M = 1500;

export function useWeather(
  position: LngLat | null,
  station: string,
): { weather: Weather | null; error: string | null } {
  const [weather, setWeather] = useState<Weather | null>(null);
  const [error, setError] = useState<string | null>(null);
  const last = useRef<{ at: number; position: LngLat; ok: boolean } | null>(null);
  const inFlight = useRef(false);
  // Set on every mount, not just initialized: StrictMode (the admin) mounts, unmounts and mounts again, and a flag left
  // false by that first cleanup dropped every reading.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!position || inFlight.current) return;
    const prev = last.current;
    const stale =
      !prev ||
      Date.now() - prev.at > (prev.ok ? MAX_AGE_MS : RETRY_MS) ||
      distanceMeters(prev.position, position) > MAX_MOVE_M;
    if (!stale) return;
    inFlight.current = true;
    fetchWeather(position, station)
      .then((w) => {
        last.current = { at: Date.now(), position, ok: true };
        console.log('[walk] weather', JSON.stringify(w));
        if (mounted.current) {
          setWeather(w);
          setError(null);
        }
      })
      .catch((err) => {
        last.current = { at: Date.now(), position, ok: false };
        console.warn('[walk] weather failed', err);
        if (mounted.current) setError(String((err as Error)?.message ?? err));
      })
      .finally(() => {
        inFlight.current = false;
      });
  }, [position, station]);

  return { weather, error };
}
