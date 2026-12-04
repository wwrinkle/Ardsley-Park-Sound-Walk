// The current weather at the walker, for patterns to use, combined from two free services that need no API key and
// allow browser requests:
//
// - A point estimate at the walker's position from Open-Meteo (https://open-meteo.com): a weather model (in the US,
//   mostly NOAA's 3 km HRRR), updated every 15 minutes. Always complete, but its precipitation is modeled and can miss
//   light rain.
// - The latest observation from a nearby weather station, through the US National Weather Service API
//   (https://www.weather.gov/documentation/services-web-api). What actually fell, with its type (freezing rain, hail,
//   ...), but for the station's location, mostly once an hour, and any value can be missing.
//
// Temperature, humidity, wind and cloud come from the estimate. Precipitation, fog and thunder come from the station
// while its report is recent (STATION_MAX_AGE_MS), otherwise from the estimate. If one service fails the other fills
// in. Weather is optional: the walk has to work offline, so callers treat a failed fetch as "no weather" and keep the
// last reading they had.
import type { LngLat } from './geo';

export type PrecipitationType =
  | 'drizzle'
  | 'rain'
  | 'freezing-drizzle'
  | 'freezing-rain'
  | 'snow'
  | 'snow-grains'
  | 'ice-pellets'
  | 'hail'
  | 'unknown';

// METAR's three bands ("-RA" light, "RA" moderate, "+RA" heavy), or the weather code's for the estimate.
export type PrecipitationIntensity = 'light' | 'moderate' | 'heavy';

export type Precipitation = {
  // The main type. A station can report several at once (rain and snow); all are in `types`.
  type: PrecipitationType;
  types: PrecipitationType[];
  intensity: PrecipitationIntensity;
  // Short bursts from convective cloud, rather than steady rain or snow.
  showers: boolean;
  thunder: boolean;
  // Liquid-equivalent rate: the estimate's last 15 minutes, or the station's last hour. null when the station didn't
  // report it (often).
  mmPerHour: number | null;
};

export type WeatherSource = 'estimate' | 'station';

export type Weather = {
  temperatureC: number | null;
  // Heat index or wind chill when either applies.
  feelsLikeC: number | null;
  humidityPercent: number | null;
  // 10 m above ground.
  windSpeedMs: number | null;
  windGustMs: number | null;
  // Where the wind blows FROM, in degrees clockwise from north (0 = a north wind, 90 = an east wind). null when calm
  // or variable.
  windDirectionDeg: number | null;
  cloudCoverPercent: number | null;
  fog: boolean;
  thunder: boolean;
  // null when it is not precipitating.
  precipitation: Precipitation | null;
  // Which service the precipitation, fog and thunder came from.
  precipitationSource: WeatherSource | null;
  // A plain-English summary from the same source as the precipitation ("Light Rain and Fog/Mist").
  description: string;
  // What each service returned, or null if it failed. Times are ISO 8601.
  estimate: { time: string } | null;
  station: { id: string; name: string; observedAt: string } | null;
};

// A station report older than this no longer says whether it's raining now. Reports come just before each hour.
export const STATION_MAX_AGE_MS = 90 * 60 * 1000;

// ---------------------------------------------------------------------------------------------------------------------
// Fetching

const ESTIMATE_FIELDS = [
  'temperature_2m',
  'apparent_temperature',
  'relative_humidity_2m',
  'wind_speed_10m',
  'wind_gusts_10m',
  'wind_direction_10m',
  'cloud_cover',
  'precipitation',
  'snowfall',
  'weather_code',
];

export function estimateUrl([lng, lat]: LngLat): string {
  return (
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
    `&current=${ESTIMATE_FIELDS.join(',')}&wind_speed_unit=ms&timezone=GMT`
  );
}

export function stationUrl(stationId: string): string {
  return `https://api.weather.gov/stations/${encodeURIComponent(stationId)}/observations/latest`;
}

// The NWS asks for an identifying User-Agent. Browsers don't let pages set it and send their own, which it accepts.
const NWS_HEADERS = {
  Accept: 'application/geo+json',
  'User-Agent': 'ArdsleyParkSoundWalk (github.com/wwrinkle/Ardsley-Park-Sound-Walk)',
};

async function getJson(url: string, fetchFn: typeof fetch, init?: RequestInit): Promise<unknown> {
  const response = await fetchFn(url, init);
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  return response.json();
}

// Both services at once. Throws only if both fail.
export async function fetchWeather(
  position: LngLat,
  stationId: string,
  fetchFn: typeof fetch = fetch,
  now: number = Date.now(),
): Promise<Weather> {
  const [estimate, station] = await Promise.allSettled([
    getJson(estimateUrl(position), fetchFn).then(parseEstimate),
    getJson(stationUrl(stationId), fetchFn, { headers: NWS_HEADERS }).then(parseStation),
  ]);
  if (estimate.status === 'rejected' && station.status === 'rejected') {
    throw new Error(`weather: estimate failed (${estimate.reason}); station failed (${station.reason})`);
  }
  return combineWeather(
    estimate.status === 'fulfilled' ? estimate.value : null,
    station.status === 'fulfilled' ? station.value : null,
    now,
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Combining

// What either service gives, in the same shape.
export type Reading = {
  time: string;
  temperatureC: number | null;
  feelsLikeC: number | null;
  humidityPercent: number | null;
  windSpeedMs: number | null;
  windGustMs: number | null;
  windDirectionDeg: number | null;
  cloudCoverPercent: number | null;
  fog: boolean;
  thunder: boolean;
  precipitation: Precipitation | null;
  description: string;
};

export type StationReading = Reading & { stationId: string; stationName: string };

export function combineWeather(estimate: Reading | null, station: StationReading | null, now: number): Weather {
  const stationFresh = station !== null && now - Date.parse(station.time) <= STATION_MAX_AGE_MS;
  // Precipitation: a recent station report, else the estimate, else an old station report (better than nothing).
  const sky = stationFresh ? station : (estimate ?? station);
  const pick = <K extends keyof Reading>(key: K): Reading[K] | null => estimate?.[key] ?? station?.[key] ?? null;
  return {
    temperatureC: pick('temperatureC'),
    feelsLikeC: pick('feelsLikeC'),
    humidityPercent: pick('humidityPercent'),
    windSpeedMs: pick('windSpeedMs'),
    windGustMs: pick('windGustMs'),
    windDirectionDeg: pick('windDirectionDeg'),
    cloudCoverPercent: pick('cloudCoverPercent'),
    fog: sky?.fog ?? false,
    thunder: sky?.thunder ?? false,
    precipitation: sky?.precipitation ?? null,
    precipitationSource: sky === null ? null : sky === station ? 'station' : 'estimate',
    description: sky?.description ?? '',
    estimate: estimate ? { time: estimate.time } : null,
    station: station ? { id: station.stationId, name: station.stationName, observedAt: station.time } : null,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Open-Meteo point estimate

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// WMO weather codes as Open-Meteo uses them (https://open-meteo.com/en/docs, "WMO Weather interpretation codes").
type CodeInfo = {
  description: string;
  precipitation?: [PrecipitationType, PrecipitationIntensity, { showers?: boolean; thunder?: boolean }?];
  fog?: boolean;
};

const CODES: Record<number, CodeInfo> = {
  0: { description: 'Clear sky' },
  1: { description: 'Mainly clear' },
  2: { description: 'Partly cloudy' },
  3: { description: 'Overcast' },
  45: { description: 'Fog', fog: true },
  48: { description: 'Freezing fog', fog: true },
  51: { description: 'Light drizzle', precipitation: ['drizzle', 'light'] },
  53: { description: 'Moderate drizzle', precipitation: ['drizzle', 'moderate'] },
  55: { description: 'Dense drizzle', precipitation: ['drizzle', 'heavy'] },
  56: { description: 'Light freezing drizzle', precipitation: ['freezing-drizzle', 'light'] },
  57: { description: 'Dense freezing drizzle', precipitation: ['freezing-drizzle', 'heavy'] },
  61: { description: 'Light rain', precipitation: ['rain', 'light'] },
  63: { description: 'Moderate rain', precipitation: ['rain', 'moderate'] },
  65: { description: 'Heavy rain', precipitation: ['rain', 'heavy'] },
  66: { description: 'Light freezing rain', precipitation: ['freezing-rain', 'light'] },
  67: { description: 'Heavy freezing rain', precipitation: ['freezing-rain', 'heavy'] },
  71: { description: 'Light snow', precipitation: ['snow', 'light'] },
  73: { description: 'Moderate snow', precipitation: ['snow', 'moderate'] },
  75: { description: 'Heavy snow', precipitation: ['snow', 'heavy'] },
  77: { description: 'Snow grains', precipitation: ['snow-grains', 'light'] },
  80: { description: 'Light rain showers', precipitation: ['rain', 'light', { showers: true }] },
  81: { description: 'Moderate rain showers', precipitation: ['rain', 'moderate', { showers: true }] },
  82: { description: 'Violent rain showers', precipitation: ['rain', 'heavy', { showers: true }] },
  85: { description: 'Light snow showers', precipitation: ['snow', 'light', { showers: true }] },
  86: { description: 'Heavy snow showers', precipitation: ['snow', 'heavy', { showers: true }] },
  95: { description: 'Thunderstorm', precipitation: ['rain', 'moderate', { showers: true, thunder: true }] },
  96: {
    description: 'Thunderstorm with light hail',
    precipitation: ['hail', 'moderate', { showers: true, thunder: true }],
  },
  99: {
    description: 'Thunderstorm with heavy hail',
    precipitation: ['hail', 'heavy', { showers: true, thunder: true }],
  },
};

const ORDER: PrecipitationIntensity[] = ['light', 'moderate', 'heavy'];
const heavier = (a: PrecipitationIntensity, b: PrecipitationIntensity) =>
  ORDER.indexOf(a) >= ORDER.indexOf(b) ? a : b;

// Rain-rate bands (American Meteorological Society): light below 2.5 mm/h, heavy above 7.6 mm/h.
function intensityForRate(mmPerHour: number): PrecipitationIntensity {
  return mmPerHour < 2.5 ? 'light' : mmPerHour <= 7.6 ? 'moderate' : 'heavy';
}

export function parseEstimate(json: unknown): Reading {
  const current = isObject(json) && isObject(json.current) ? json.current : null;
  if (!current || typeof current.time !== 'string') throw new Error('estimate response has no "current" block');
  const num = (key: string) => {
    const v = current[key];
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`estimate response: "${key}" is not a number`);
    return v;
  };
  const code = num('weather_code');
  const info = CODES[code] ?? { description: `Weather code ${code}` };
  // "precipitation" is the total over the reading's interval (15 minutes); snowfall is in cm of snow.
  const intervalS = typeof current.interval === 'number' && current.interval > 0 ? current.interval : 900;
  const mmPerHour = (num('precipitation') * 3600) / intervalS;

  let precipitation: Precipitation | null = null;
  if (info.precipitation) {
    const [type, band, extra = {}] = info.precipitation;
    precipitation = {
      type,
      types: [type],
      // The code's band, raised if the modeled rate is heavier.
      intensity: heavier(intensityForRate(mmPerHour), band),
      showers: extra.showers ?? false,
      thunder: extra.thunder ?? false,
      mmPerHour,
    };
  } else if (mmPerHour > 0) {
    // Precipitation without a matching weather code: go by the rate, and snowfall for the type.
    const type = num('snowfall') > 0 ? 'snow' : 'rain';
    precipitation = {
      type,
      types: [type],
      intensity: intensityForRate(mmPerHour),
      showers: false,
      thunder: false,
      mmPerHour,
    };
  }

  return {
    time: `${current.time}Z`,
    temperatureC: num('temperature_2m'),
    feelsLikeC: num('apparent_temperature'),
    humidityPercent: num('relative_humidity_2m'),
    windSpeedMs: num('wind_speed_10m'),
    windGustMs: num('wind_gusts_10m'),
    windDirectionDeg: num('wind_direction_10m'),
    cloudCoverPercent: num('cloud_cover'),
    fog: info.fog ?? false,
    thunder: precipitation?.thunder ?? false,
    precipitation,
    description: info.description,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// NWS station observation

type Quantity = { unitCode?: string; value?: number | null } | null | undefined;

// A measurement in this file's units, or null when missing.
function quantity(q: Quantity, to?: 'm/s'): number | null {
  const v = q?.value;
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  if (to === 'm/s') {
    if (q?.unitCode?.endsWith('km_h-1')) return v / 3.6;
    if (q?.unitCode?.endsWith('m_s-1')) return v;
    throw new Error(`station response: unexpected speed unit ${q?.unitCode}`);
  }
  return v;
}

// The NWS's decoded METAR present-weather entries: `weather` is the phenomenon ("rain", "fog_mist"), `modifier` the
// descriptor ("freezing", "showers", "thunderstorms").
type PresentWeather = { intensity?: string | null; modifier?: string | null; weather?: string | null };

const STATION_TYPES: Record<string, PrecipitationType> = {
  drizzle: 'drizzle',
  rain: 'rain',
  snow: 'snow',
  snow_grains: 'snow-grains',
  ice_pellets: 'ice-pellets',
  hail: 'hail',
  small_hail: 'hail',
  unknown: 'unknown',
};

// METAR sky cover as a percentage: few 1-2 oktas, scattered 3-4, broken 5-7, overcast 8.
const CLOUD_PERCENT: Record<string, number> = { CLR: 0, SKC: 0, FEW: 25, SCT: 50, BKN: 75, OVC: 100, VV: 100 };

export function parseStation(json: unknown): StationReading {
  const p = isObject(json) && isObject(json.properties) ? json.properties : null;
  if (!p || typeof p.timestamp !== 'string') throw new Error('station response is not an observation');
  const q = (key: string) => p[key] as Quantity;

  const present = (Array.isArray(p.presentWeather) ? p.presentWeather : []) as PresentWeather[];
  const types: PrecipitationType[] = [];
  let intensity: PrecipitationIntensity | null = null;
  let showers = false;
  let thunder = false;
  let fog = false;
  for (const w of present) {
    if (w.modifier === 'thunderstorms' || w.weather === 'thunderstorms') thunder = true;
    if (w.weather === 'fog' || w.weather === 'fog_mist') fog = true;
    let type = STATION_TYPES[w.weather ?? ''];
    if (!type) continue;
    if (w.modifier === 'freezing' && type === 'rain') type = 'freezing-rain';
    if (w.modifier === 'freezing' && type === 'drizzle') type = 'freezing-drizzle';
    if (!types.includes(type)) types.push(type);
    if (w.modifier === 'showers') showers = true;
    const band = w.intensity === 'light' ? 'light' : w.intensity === 'heavy' ? 'heavy' : 'moderate';
    intensity = intensity ? heavier(band, intensity) : band;
  }
  const mmLastHour = quantity(q('precipitationLastHour'));
  const precipitation: Precipitation | null =
    types.length > 0 && intensity
      ? { type: types[0], types, intensity, showers: showers || thunder, thunder, mmPerHour: mmLastHour }
      : null;

  const layers = (Array.isArray(p.cloudLayers) ? p.cloudLayers : []) as { amount?: string }[];
  const covers = layers.map((l) => CLOUD_PERCENT[l.amount ?? '']).filter((c) => c !== undefined);

  const temperatureC = quantity(q('temperature'));
  return {
    stationId: typeof p.stationId === 'string' ? p.stationId : '',
    stationName: typeof p.stationName === 'string' ? p.stationName : '',
    time: p.timestamp,
    temperatureC,
    feelsLikeC: quantity(q('heatIndex')) ?? quantity(q('windChill')) ?? temperatureC,
    humidityPercent: quantity(q('relativeHumidity')),
    windSpeedMs: quantity(q('windSpeed'), 'm/s'),
    windGustMs: quantity(q('windGust'), 'm/s'),
    windDirectionDeg: quantity(q('windDirection')),
    cloudCoverPercent: covers.length > 0 ? Math.max(...covers) : null,
    fog,
    thunder,
    precipitation,
    description: typeof p.textDescription === 'string' ? p.textDescription : '',
  };
}

// A compass name for a wind direction: 0 -> "N", 225 -> "SW".
export function compassPoint(degrees: number): string {
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return points[Math.round((((degrees % 360) + 360) % 360) / 45) % 8];
}
