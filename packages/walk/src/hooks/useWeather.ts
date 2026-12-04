// React's view of a weather service (weatherService.ts): hands it each position and re-renders when its reading
// changes. The service owns the reading and the fetching, so nothing here depends on how often the component mounts
// (StrictMode mounts twice): subscribing and update() are both safe to repeat.
import { useEffect, useSyncExternalStore } from 'react';
import type { LngLat } from '@ardsley-park-sound-walk/core';
import type { WeatherService, WeatherState } from '../values/weatherService';

export function useWeather(service: WeatherService, position: LngLat | null): WeatherState {
  useEffect(() => {
    if (position) service.update(position);
  }, [service, position]);
  return useSyncExternalStore(service.subscribe, service.getSnapshot);
}
