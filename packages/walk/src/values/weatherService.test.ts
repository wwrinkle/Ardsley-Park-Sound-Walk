import type { LngLat, Weather } from '@ardsley-park-sound-walk/core';
import { createWeatherService, WEATHER_MAX_AGE_MS, WEATHER_RETRY_MS, type WeatherService } from './weatherService';

const HERE: LngLat = [-75.1509, 40.1262];
const NEARBY: LngLat = [-75.1409, 40.1262]; // about 850 m east
const FAR: LngLat = [-75.1109, 40.1262]; // about 3.4 km east

const reading = (temperatureC: number): Weather => ({
  temperatureC,
  feelsLikeC: temperatureC,
  humidityPercent: 50,
  windSpeedMs: 3,
  windGustMs: 5,
  windDirectionDeg: 270,
  cloudCoverPercent: 0,
  fog: false,
  thunder: false,
  precipitation: null,
  precipitationSource: 'station',
  description: 'Clear',
  estimate: null,
  station: null,
});

// A fake fetch whose calls the test settles by hand, and a clock it moves by hand.
function setup() {
  const calls: { position: LngLat; resolve: (w: Weather) => void; reject: (e: Error) => void }[] = [];
  let time = 0;
  const service = createWeatherService('KPNE', {
    fetch: (position) =>
      new Promise<Weather>((resolve, reject) => {
        calls.push({ position, resolve, reject });
      }),
    now: () => time,
    log: false,
  });
  return {
    service,
    calls,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

// Lets the fake fetch's .then/.catch/.finally run.
const settle = () => new Promise((r) => setTimeout(r, 0));

async function fetched(service: WeatherService, calls: ReturnType<typeof setup>['calls'], w: Weather) {
  calls[calls.length - 1].resolve(w);
  await settle();
  return service.getSnapshot();
}

describe('createWeatherService', () => {
  it('starts empty and fetches on the first position', async () => {
    const { service, calls } = setup();
    expect(service.getSnapshot()).toEqual({ weather: null, error: null });
    service.update(HERE);
    expect(calls).toHaveLength(1);
    expect(calls[0].position).toEqual(HERE);
    expect((await fetched(service, calls, reading(11))).weather?.temperatureC).toBe(11);
  });

  it('runs one fetch at a time', () => {
    const { service, calls } = setup();
    service.update(HERE);
    service.update(HERE);
    service.update(FAR);
    expect(calls).toHaveLength(1);
  });

  it('keeps a fresh reading, and refetches once it is stale', async () => {
    const { service, calls, advance } = setup();
    service.update(HERE);
    await fetched(service, calls, reading(11));
    advance(WEATHER_MAX_AGE_MS);
    service.update(NEARBY);
    expect(calls).toHaveLength(1);
    advance(1);
    service.update(NEARBY);
    expect(calls).toHaveLength(2);
    expect((await fetched(service, calls, reading(12))).weather?.temperatureC).toBe(12);
  });

  it('refetches at once after moving more than 1.5 km', async () => {
    const { service, calls } = setup();
    service.update(HERE);
    await fetched(service, calls, reading(11));
    service.update(FAR);
    expect(calls).toHaveLength(2);
  });

  it('keeps the last reading when a fetch fails, and retries sooner', async () => {
    const { service, calls, advance } = setup();
    service.update(HERE);
    await fetched(service, calls, reading(11));
    advance(WEATHER_MAX_AGE_MS + 1);
    service.update(HERE);
    calls[1].reject(new Error('offline'));
    await settle();
    expect(service.getSnapshot()).toEqual({ weather: reading(11), error: 'offline' });

    advance(WEATHER_RETRY_MS);
    service.update(HERE);
    expect(calls).toHaveLength(2);
    advance(1);
    service.update(HERE);
    expect(calls).toHaveLength(3);
    expect(await fetched(service, calls, reading(13))).toEqual({ weather: reading(13), error: null });
  });

  it('keeps the same snapshot until something changes', async () => {
    const { service, calls } = setup();
    const before = service.getSnapshot();
    service.update(HERE);
    expect(service.getSnapshot()).toBe(before);
    const after = await fetched(service, calls, reading(11));
    expect(after).not.toBe(before);
    expect(service.getSnapshot()).toBe(after);
  });

  it('notifies subscribers, and not after they unsubscribe', async () => {
    const { service, calls } = setup();
    const kept = jest.fn();
    const dropped = jest.fn();
    service.subscribe(kept);
    service.subscribe(dropped)();
    service.update(HERE);
    await fetched(service, calls, reading(11));
    expect(kept).toHaveBeenCalledTimes(1);
    expect(dropped).not.toHaveBeenCalled();
  });

  // React's StrictMode mounts, unmounts and mounts again: the reading must still arrive.
  it('delivers to a listener that subscribed, unsubscribed and subscribed again', async () => {
    const { service, calls } = setup();
    const listener = jest.fn();
    service.subscribe(listener)();
    service.update(HERE);
    service.subscribe(listener);
    service.update(HERE);
    expect(calls).toHaveLength(1);
    expect((await fetched(service, calls, reading(11))).weather).toEqual(reading(11));
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
