import estimateFixture from './fixtures/ardsley-estimate.json';
import stationFixture from './fixtures/kpne-observation.json';
import {
  combineWeather,
  compassPoint,
  estimateUrl,
  fetchWeather,
  parseEstimate,
  parseStation,
  stationUrl,
  STATION_MAX_AGE_MS,
  type Reading,
} from './weather';

// Real responses, captured 2026-09-29 around 01:45 UTC: Open-Meteo at Ardsley Park (overcast, dry) and the KPNE
// station (light rain and mist, reported at 00:54).
const ARDSLEY: [number, number] = [-75.1503, 40.1266];
const NOW = Date.parse('2026-09-29T01:50:00Z');

function estimate(overrides: Record<string, unknown> = {}) {
  return { current: { ...estimateFixture.current, ...overrides } };
}
function station(overrides: Record<string, unknown> = {}) {
  return { properties: { ...stationFixture.properties, ...overrides } };
}

describe('parseEstimate', () => {
  it('reads a dry reading', () => {
    expect(parseEstimate(estimate())).toEqual({
      time: '2026-09-29T01:45Z',
      temperatureC: 17.7,
      feelsLikeC: 18.1,
      humidityPercent: 92,
      windSpeedMs: 1.04,
      windGustMs: 2.2,
      windDirectionDeg: 197,
      cloudCoverPercent: 100,
      fog: false,
      thunder: false,
      precipitation: null,
      description: 'Overcast',
    });
  });

  it('takes the type and intensity from the weather code, and the 15-minute total as a rate per hour', () => {
    expect(parseEstimate(estimate({ weather_code: 63, precipitation: 1 })).precipitation).toEqual({
      type: 'rain',
      types: ['rain'],
      intensity: 'moderate',
      showers: false,
      thunder: false,
      mmPerHour: 4,
    });
  });

  it('raises the intensity when the modeled rate is heavier than the code says', () => {
    expect(parseEstimate(estimate({ weather_code: 80, precipitation: 3 })).precipitation).toMatchObject({
      intensity: 'heavy',
      showers: true,
      mmPerHour: 12,
    });
  });

  it('reports snow, hail, thunder and fog', () => {
    expect(parseEstimate(estimate({ weather_code: 86 })).precipitation).toMatchObject({ type: 'snow', showers: true });
    const hail = parseEstimate(estimate({ weather_code: 99 }));
    expect(hail.precipitation).toMatchObject({ type: 'hail', intensity: 'heavy' });
    expect(hail.thunder).toBe(true);
    expect(parseEstimate(estimate({ weather_code: 56 })).precipitation?.type).toBe('freezing-drizzle');
    expect(parseEstimate(estimate({ weather_code: 45 })).fog).toBe(true);
  });

  it('goes by the rate when the code shows no precipitation', () => {
    expect(parseEstimate(estimate({ precipitation: 0.2 })).precipitation).toMatchObject({
      type: 'rain',
      intensity: 'light',
    });
    expect(parseEstimate(estimate({ precipitation: 0.2, snowfall: 0.1 })).precipitation?.type).toBe('snow');
  });

  it('rejects a malformed response', () => {
    expect(() => parseEstimate({})).toThrow('no "current"');
    expect(() => parseEstimate(estimate({ temperature_2m: null }))).toThrow('temperature_2m');
  });
});

describe('parseStation', () => {
  it('reads a real observation: light rain and mist, wind in km/h', () => {
    const r = parseStation(stationFixture);
    expect(r).toMatchObject({
      stationId: 'KPNE',
      time: '2026-09-29T00:54:00+00:00',
      temperatureC: 17.2,
      feelsLikeC: 17.2,
      windDirectionDeg: 30,
      windGustMs: null,
      cloudCoverPercent: 100,
      fog: true,
      thunder: false,
      description: 'Light Rain and Fog/Mist',
      precipitation: {
        type: 'rain',
        types: ['rain'],
        intensity: 'light',
        showers: false,
        thunder: false,
        mmPerHour: 0.5,
      },
    });
    expect(r.windSpeedMs).toBeCloseTo(3.1);
    expect(r.humidityPercent).toBeCloseTo(93.25);
  });

  it('decodes freezing, showers, thunder and mixed types, taking the heaviest intensity', () => {
    const r = parseStation(
      station({
        presentWeather: [
          { intensity: 'heavy', modifier: 'thunderstorms', weather: 'rain' },
          { intensity: null, modifier: 'showers', weather: 'small_hail' },
          { intensity: 'light', modifier: 'freezing', weather: 'drizzle' },
        ],
      }),
    );
    expect(r.thunder).toBe(true);
    expect(r.fog).toBe(false);
    expect(r.precipitation).toMatchObject({
      type: 'rain',
      types: ['rain', 'hail', 'freezing-drizzle'],
      intensity: 'heavy',
      showers: true,
    });
  });

  it('reports no precipitation when there is no present weather', () => {
    expect(parseStation(station({ presentWeather: [] })).precipitation).toBeNull();
  });

  it('rejects a response that is not an observation', () => {
    expect(() => parseStation({ title: 'Not Found' })).toThrow('not an observation');
  });
});

describe('combineWeather', () => {
  const est = parseEstimate(estimateFixture);
  const obs = parseStation(stationFixture);

  it('takes temperature and wind from the estimate, precipitation from a recent station report', () => {
    const w = combineWeather(est, obs, NOW);
    expect(w).toMatchObject({
      temperatureC: 17.7,
      windDirectionDeg: 197,
      precipitation: { type: 'rain', intensity: 'light' },
      precipitationSource: 'station',
      fog: true,
      description: 'Light Rain and Fog/Mist',
      estimate: { time: '2026-09-29T01:45Z' },
      station: { id: 'KPNE', observedAt: '2026-09-29T00:54:00+00:00' },
    });
  });

  it('takes precipitation from the estimate once the station report is too old', () => {
    const later = Date.parse(obs.time) + STATION_MAX_AGE_MS + 1;
    const w = combineWeather(est, obs, later);
    expect(w.precipitation).toBeNull();
    expect(w.precipitationSource).toBe('estimate');
    expect(w.description).toBe('Overcast');
  });

  it('fills in from whichever service answered', () => {
    const stationOnly = combineWeather(null, obs, NOW);
    expect(stationOnly.temperatureC).toBe(17.2);
    expect(stationOnly.precipitationSource).toBe('station');
    expect(stationOnly.estimate).toBeNull();

    const estimateOnly = combineWeather(est, null, NOW);
    expect(estimateOnly.precipitationSource).toBe('estimate');
    expect(estimateOnly.station).toBeNull();
  });

  it('uses the station for a value the estimate lacks', () => {
    const partial: Reading = { ...est, windGustMs: null };
    expect(combineWeather(partial, { ...obs, windGustMs: 9 }, NOW).windGustMs).toBe(9);
  });
});

describe('fetchWeather', () => {
  const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

  it('asks both services and combines them', async () => {
    const fetchFn = jest.fn(async (url: string) => ok(url.includes('open-meteo') ? estimateFixture : stationFixture));
    const w = await fetchWeather(ARDSLEY, 'KPNE', fetchFn as unknown as typeof fetch, NOW);
    expect(w.temperatureC).toBe(17.7);
    expect(w.precipitationSource).toBe('station');
    const urls = fetchFn.mock.calls.map((c) => c[0]);
    expect(urls).toEqual([estimateUrl(ARDSLEY), stationUrl('KPNE')]);
    expect(urls[0]).toContain('latitude=40.1266&longitude=-75.1503');
    expect(urls[0]).toContain('wind_speed_unit=ms');
  });

  it('still answers when one service fails', async () => {
    const fetchFn = async (url: string) =>
      url.includes('open-meteo') ? { ok: false, status: 503 } : ok(stationFixture);
    const w = await fetchWeather(ARDSLEY, 'KPNE', fetchFn as unknown as typeof fetch, NOW);
    expect(w.estimate).toBeNull();
    expect(w.temperatureC).toBe(17.2);
  });

  it('throws when both fail', async () => {
    const fetchFn = async () => {
      throw new Error('offline');
    };
    await expect(fetchWeather(ARDSLEY, 'KPNE', fetchFn as unknown as typeof fetch)).rejects.toThrow('offline');
  });
});

it('names compass points', () => {
  expect([0, 44, 90, 225, 304, 359, -90].map(compassPoint)).toEqual(['N', 'NE', 'E', 'SW', 'NW', 'N', 'W']);
});
