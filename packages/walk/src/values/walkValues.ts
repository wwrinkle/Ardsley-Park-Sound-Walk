// The values patterns may act on (docs/ARCHITECTURE.md, section 5.1): the walker's position and speed, every zone's
// level, the distance to every distance point, the lap counts and the weather. The live values come from GPS and the
// weather services. The rich view's metadata panel can override any of them for the session, so the user hears how a pattern
// responds; playback reads the effective values, the live ones with the overrides applied.
//
// Every value has a key, which the overrides and the panel address it by:
//   position                    [longitude, latitude]; overriding it is moving the pin (useWalk applies it first, so
//                               the zone levels, distances and laps follow it)
//   speed                       meters per second, the latest fix's
//   avgSpeed                    meters per second, averaged over the last few seconds of fixes (trackSpeed in
//                               packages/core/src/speed.ts)
//   heading                     degrees clockwise from north: the way the walker is walking (trackHeading in
//                               packages/core/src/heading.ts)
//   zone:<zone id>              the zone's level, 0 to 1 (0 outside it)
//   distance:<point id>         meters from the walker to the point
//   laps:<point id>             completed laps around a lap point
//   lapProgress:<point id>      how far round the lap in progress is, 0 to 1
//   weather:<field>             one of WEATHER_FIELDS (precipitation takes a Precipitation, or null for dry)
import type { DistancePoint, LapCount, LngLat, Precipitation, Weather, Zone } from '@ardsley-park-sound-walk/core';

export type LapValue = { laps: number; progress: number; counting: boolean };

// Where the walker's position comes from: GPS (native), or the pin (the only source on web, the simulate mode on
// native). GPS wanders, so zone edges get a dead band for it (useZoneLevels); the pin is exact.
export type PositionSource = 'gps' | 'pin';

export type WalkValues = {
  // Null before GPS has a fix (and always live on web, which has no GPS).
  position: LngLat | null;
  // The latest fix's speed: instantaneous, and noisy at walking pace.
  speedMs: number | null;
  // The speed averaged over the last few seconds: what to switch a pattern on.
  avgSpeedMs: number | null;
  // The way the walker is walking, in degrees clockwise from north: taken over a few meters, and kept while they stand
  // still. Null until they've walked that far.
  headingDeg: number | null;
  // By zone id, every zone.
  zones: Record<string, number>;
  // By point id, every point; empty until there is a position.
  distances: Record<string, number>;
  // By point id, every point: its compass bearing from the walker, in degrees clockwise from north. Empty until there
  // is a position.
  bearings: Record<string, number>;
  // By point id, every lap point (0 laps until the walker is counted).
  laps: Record<string, LapValue>;
  weather: Weather | null;
};

// The weather fields a pattern may act on. The rest of Weather says where a reading came from.
export const WEATHER_FIELDS = [
  'temperatureC',
  'feelsLikeC',
  'humidityPercent',
  'windSpeedMs',
  'windGustMs',
  'windDirectionDeg',
  'cloudCoverPercent',
  'fog',
  'thunder',
  'precipitation',
] as const satisfies readonly (keyof Weather)[];

export type WeatherField = (typeof WEATHER_FIELDS)[number];

export type ValueKey =
  | 'position'
  | 'speed'
  | 'avgSpeed'
  | 'heading'
  | `zone:${string}`
  | `distance:${string}`
  | `laps:${string}`
  | `lapProgress:${string}`
  | `weather:${WeatherField}`;

export type Value = number | boolean | LngLat | Precipitation | null;

// The session's edits, by key. A key that's present is edited, even when its value is null (weather:precipitation
// null means "dry"); reverting removes the key.
export type Overrides = Readonly<Partial<Record<ValueKey, Value>>>;

// Weather to apply overrides to when there is no live reading (offline, or not fetched yet), so the panel can still
// make it rain.
const NO_WEATHER: Weather = {
  temperatureC: null,
  feelsLikeC: null,
  humidityPercent: null,
  windSpeedMs: null,
  windGustMs: null,
  windDirectionDeg: null,
  cloudCoverPercent: null,
  fog: false,
  thunder: false,
  precipitation: null,
  precipitationSource: null,
  description: '',
  estimate: null,
  station: null,
};

const NO_LAPS: LapValue = { laps: 0, progress: 0, counting: false };

export type LiveInputs = {
  // From GPS.
  position: LngLat | null;
  speedMs: number | null;
  avgSpeedMs: number | null;
  // At the effective position, like the rest below.
  headingDeg: number | null;
  zones: Zone[];
  // The rest are at the effective position (the pin, when it's moved).
  levels: { zone: Zone; level: number }[];
  distances: { point: DistancePoint; meters: number; bearingDeg: number }[];
  points: DistancePoint[];
  laps: LapCount[];
  weather: Weather | null;
};

export function liveValues({
  position,
  speedMs,
  avgSpeedMs,
  headingDeg,
  zones,
  levels,
  distances,
  points,
  laps,
  weather,
}: LiveInputs): WalkValues {
  const values: WalkValues = {
    position,
    speedMs,
    avgSpeedMs,
    headingDeg,
    zones: {},
    distances: {},
    bearings: {},
    laps: {},
    weather,
  };
  for (const zone of zones) values.zones[zone.id] = 0;
  for (const { zone, level } of levels) values.zones[zone.id] = level;
  for (const { point, meters, bearingDeg } of distances) {
    values.distances[point.id] = meters;
    values.bearings[point.id] = bearingDeg;
  }
  for (const point of points) if (point.laps) values.laps[point.id] = NO_LAPS;
  for (const { point, laps: n, progress, counting } of laps) values.laps[point.id] = { laps: n, progress, counting };
  return values;
}

function split(key: ValueKey): [string, string] {
  const at = key.indexOf(':');
  return at < 0 ? [key, ''] : [key.slice(0, at), key.slice(at + 1)];
}

// A value by key, or undefined when there is none (a distance before the first position, say).
export function valueAt(values: WalkValues, key: ValueKey): Value | undefined {
  const [kind, id] = split(key);
  switch (kind) {
    case 'position':
      return values.position ?? undefined;
    case 'speed':
      return values.speedMs ?? undefined;
    case 'avgSpeed':
      return values.avgSpeedMs ?? undefined;
    case 'heading':
      return values.headingDeg ?? undefined;
    case 'zone':
      return values.zones[id];
    case 'distance':
      return values.distances[id];
    case 'laps':
      return values.laps[id]?.laps;
    case 'lapProgress':
      return values.laps[id]?.progress;
    case 'weather':
      return values.weather ? values.weather[id as WeatherField] : undefined;
  }
  return undefined;
}

// The live values with the overrides applied. Returns `live` itself when there are none. A weather override on no
// live weather starts from an empty reading. The weather's description isn't rewritten to match.
export function applyOverrides(live: WalkValues, overrides: Overrides): WalkValues {
  const entries = Object.entries(overrides) as [ValueKey, Value][];
  if (entries.length === 0) return live;
  const out: WalkValues = {
    ...live,
    zones: { ...live.zones },
    distances: { ...live.distances },
    laps: { ...live.laps },
  };
  let weather: Record<string, unknown> | null = null;
  for (const [key, value] of entries) {
    const [kind, id] = split(key);
    switch (kind) {
      case 'position':
        out.position = value as LngLat;
        break;
      case 'speed':
        out.speedMs = value as number;
        break;
      case 'avgSpeed':
        out.avgSpeedMs = value as number;
        break;
      case 'heading':
        out.headingDeg = value as number;
        break;
      case 'zone':
        out.zones[id] = value as number;
        break;
      case 'distance':
        out.distances[id] = value as number;
        break;
      case 'laps':
        out.laps[id] = { ...(out.laps[id] ?? NO_LAPS), laps: value as number };
        break;
      case 'lapProgress':
        out.laps[id] = { ...(out.laps[id] ?? NO_LAPS), progress: value as number };
        break;
      case 'weather':
        weather ??= { ...(live.weather ?? NO_WEATHER) };
        weather[id] = value;
        break;
    }
  }
  if (weather) out.weather = weather as Weather;
  return out;
}

// A new set of overrides with one value set, or with it reverted to live (`value` undefined).
export function withOverride(overrides: Overrides, key: ValueKey, value: Value | undefined): Overrides {
  const next: Partial<Record<ValueKey, Value>> = { ...overrides };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
}

export function isEdited(overrides: Overrides, key: ValueKey): boolean {
  return Object.prototype.hasOwnProperty.call(overrides, key);
}
