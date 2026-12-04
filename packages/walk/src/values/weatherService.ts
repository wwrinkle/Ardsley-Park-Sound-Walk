// The current weather at the walker (packages/core/src/weather.ts): Open-Meteo's estimate at the position, plus the
// nearest weather station's observed precipitation. A plain service, outside React: its reading outlives any one
// render or effect, so React subscribes to it (useWeather) instead of holding it.
//
// It refetches when it's given a position and the last reading is stale, not on a timer: plain timers freeze on Android
// with the screen locked, but position updates keep coming. One fetch at a time; a failed fetch (offline, say) keeps
// the last reading and retries sooner. The walk never waits on the weather.
import { distanceMeters, fetchWeather, type LngLat, type Weather } from '@ardsley-park-sound-walk/core';

// Open-Meteo updates every 15 minutes; the station reports hourly, plus extra reports when the weather changes.
export const WEATHER_MAX_AGE_MS = 10 * 60 * 1000;
export const WEATHER_RETRY_MS = 60 * 1000;
// The estimate is on a ~3 km grid.
export const WEATHER_MAX_MOVE_M = 1500;

export type WeatherState = {
  // The last good reading, or null before the first one.
  weather: Weather | null;
  // The last fetch's error, or null once one succeeds.
  error: string | null;
};

export type WeatherService = {
  // A new position: fetches if the reading is stale and no fetch is running. Cheap to call on every position update,
  // and calling it twice with the same position does nothing more.
  update(position: LngLat): void;
  // The current state. The same object until the state changes (what useSyncExternalStore needs).
  getSnapshot(): WeatherState;
  // Calls listener after every change; returns the unsubscribe.
  subscribe(listener: () => void): () => void;
};

export type WeatherServiceOptions = {
  // For tests: the fetch and the clock.
  fetch?: (position: LngLat, station: string) => Promise<Weather>;
  now?: () => number;
  log?: boolean;
};

// `station` is the National Weather Service station nearest the walk.
export function createWeatherService(station: string, options: WeatherServiceOptions = {}): WeatherService {
  const fetchFn = options.fetch ?? ((position: LngLat, id: string) => fetchWeather(position, id));
  const now = options.now ?? Date.now;
  const log = options.log ?? true;

  let state: WeatherState = { weather: null, error: null };
  let last: { at: number; position: LngLat; ok: boolean } | null = null;
  let inFlight = false;
  const listeners = new Set<() => void>();

  const set = (next: WeatherState) => {
    state = next;
    for (const listener of [...listeners]) listener();
  };

  const isStale = (position: LngLat) =>
    !last ||
    now() - last.at > (last.ok ? WEATHER_MAX_AGE_MS : WEATHER_RETRY_MS) ||
    distanceMeters(last.position, position) > WEATHER_MAX_MOVE_M;

  return {
    update(position) {
      if (inFlight || !isStale(position)) return;
      inFlight = true;
      fetchFn(position, station)
        .then((weather) => {
          last = { at: now(), position, ok: true };
          if (log) console.log('[walk] weather', JSON.stringify(weather));
          set({ weather, error: null });
        })
        .catch((err: unknown) => {
          last = { at: now(), position, ok: false };
          if (log) console.warn('[walk] weather failed', err);
          set({ weather: state.weather, error: String((err as Error)?.message ?? err) });
        })
        .finally(() => {
          inFlight = false;
        });
    },
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
