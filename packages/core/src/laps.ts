// Lap counting around a distance point: how many times the walker has gone around it, for patterns that build up the
// more laps are walked (a track round a field, a loop path).
//
// A point counts laps when its zone registers it as a lap point, with these settings (every field optional):
//   minRadius  meters (default 15). Closer to the point than this, the direction to it swings wildly with GPS wander,
//              and the walker is cutting across the loop, not going round it.
//   maxRadius  meters, or null (the default) for no limit. Farther than this, the walker isn't on the loop.
//              Inside minRadius or beyond maxRadius, the lap in progress is dropped and completed laps are kept.
//   direction  "either" (the default), "clockwise" or "counterclockwise": which way round counts as a lap.
//   reset      "never" (the default) or "zoneExit", only for a point belonging to a zone: whether leaving the zone
//              sets its lap count back to 0.
// A point belonging to a zone counts only while the walker is in that zone. Leaving it pauses the lap in progress:
// what was walked is kept and counting picks up again on return, but the way round walked outside the zone (a
// corner cut through a hole in it, a detour) doesn't count. A global point counts everywhere (within maxRadius).
//
// A lap is one full turn of the direction from the point to the walker, whatever the path's shape: the net angle
// turned is summed, so wandering back and forth, or GPS jitter, adds nothing until a whole turn has been made.
import { offsetMeters, type LngLat } from './geo';
import type { DistancePoint } from './zones';

export const LAP_DIRECTIONS = ['either', 'clockwise', 'counterclockwise'] as const;
export const LAP_RESETS = ['never', 'zoneExit'] as const;

export type LapDirection = (typeof LAP_DIRECTIONS)[number];
export type LapReset = (typeof LAP_RESETS)[number];

export type LapSettings = {
  minRadius: number;
  maxRadius: number | null;
  direction: LapDirection;
  reset: LapReset;
};

export const LAP_DEFAULTS: LapSettings = { minRadius: 15, maxRadius: null, direction: 'either', reset: 'never' };

// A step turning more than this between two positions is a jump (a tapped pin, a GPS fix after a long gap), not
// walking: which way round it went can't be told, so it isn't counted. Walking round even a 20 m loop at a fix a
// second turns a few degrees per fix.
const MAX_STEP_RADIANS = Math.PI / 2;

// Rounding in the summed steps, so a whole turn walked counts as one.
const TOLERANCE = 1e-9;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// The `laps` property of a point, with defaults filled in. `zone` is the point's zone (null for a global point).
export function parseLapSettings(raw: unknown, zone: string | null, problems: string[]): LapSettings | null {
  if (!isObject(raw)) {
    problems.push(
      `laps must be an object (${Object.keys(LAP_DEFAULTS).join(', ')}, all optional), got ${JSON.stringify(raw)}`,
    );
    return null;
  }
  const count = problems.length;
  for (const key of Object.keys(raw)) {
    if (!(key in LAP_DEFAULTS))
      problems.push(`unknown laps setting "${key}" (known: ${Object.keys(LAP_DEFAULTS).join(', ')})`);
  }
  const settings = { ...LAP_DEFAULTS, ...raw } as LapSettings;
  const { minRadius, maxRadius, direction, reset } = settings;
  if (typeof minRadius !== 'number' || !Number.isFinite(minRadius) || minRadius < 0) {
    problems.push(`laps.minRadius must be a number of meters, 0 or more, got ${JSON.stringify(minRadius)}`);
  }
  if (maxRadius !== null && (typeof maxRadius !== 'number' || !Number.isFinite(maxRadius) || maxRadius <= minRadius)) {
    problems.push(
      `laps.maxRadius must be null or a number of meters above minRadius, got ${JSON.stringify(maxRadius)}`,
    );
  }
  if (!LAP_DIRECTIONS.includes(direction)) {
    problems.push(`laps.direction must be one of ${LAP_DIRECTIONS.join(', ')}, got ${JSON.stringify(direction)}`);
  }
  if (!LAP_RESETS.includes(reset)) {
    problems.push(`laps.reset must be one of ${LAP_RESETS.join(', ')}, got ${JSON.stringify(reset)}`);
  } else if (reset === 'zoneExit' && zone === null) {
    problems.push('laps.reset "zoneExit" needs the point to belong to a zone');
  }
  return problems.length > count ? null : settings;
}

// One lap point's count so far.
export type LapState = {
  laps: number;
  // Net turns of the lap in progress: positive counterclockwise, negative clockwise.
  turns: number;
  // Direction from the point to the walker at the last counted position, in radians (counterclockwise from east), or
  // null when the walker wasn't being counted there (turns is then paused: the next counted position starts afresh
  // from its own direction).
  bearing: number | null;
};

export type LapCount = {
  point: DistancePoint;
  // Completed laps.
  laps: number;
  // How far round the lap in progress is, 0 to 1.
  progress: number;
  // Whether the walker is where laps are counted (in the zone, between minRadius and maxRadius).
  counting: boolean;
};

const START: LapState = { laps: 0, turns: 0, bearing: null };

// Steps every lap point's count on to a new position, in the manner of trackZoneLevels. `insideZones` holds the ids
// of the zones the walker is in (trackZoneLevels' `inside`, so zone membership has the same GPS dead band); `state`
// holds the counts after the previous position (empty at the start). Pass the returned `state` in with the next
// position. Points without lap settings are skipped.
export function trackLaps(
  position: LngLat,
  points: DistancePoint[],
  insideZones: ReadonlySet<string>,
  state: ReadonlyMap<string, LapState>,
): { counts: LapCount[]; state: Map<string, LapState> } {
  const next = new Map<string, LapState>();
  const counts: LapCount[] = [];
  for (const point of points) {
    const settings = point.laps;
    if (!settings) continue;
    const s = stepLaps(position, point, settings, insideZones, state.get(point.id) ?? START);
    next.set(point.id, s);
    counts.push({
      point,
      laps: s.laps,
      progress: progressOf(s.turns, settings.direction),
      counting: s.bearing !== null,
    });
  }
  return { counts, state: next };
}

function stepLaps(
  position: LngLat,
  point: DistancePoint,
  { minRadius, maxRadius, direction, reset }: LapSettings,
  insideZones: ReadonlySet<string>,
  prev: LapState,
): LapState {
  // Out of the zone: paused, keeping the lap in progress (or everything, with reset "zoneExit", starts again).
  if (point.zone !== null && !insideZones.has(point.zone)) {
    return reset === 'zoneExit' ? START : { laps: prev.laps, turns: prev.turns, bearing: null };
  }
  const [east, north] = offsetMeters(point.position, position);
  const radius = Math.hypot(east, north);
  if (radius < minRadius || (maxRadius !== null && radius > maxRadius))
    return { laps: prev.laps, turns: 0, bearing: null };

  const bearing = Math.atan2(north, east);
  let { laps, turns } = prev;
  if (prev.bearing !== null) {
    // The shorter way round from the last bearing, -π to π.
    let step = bearing - prev.bearing;
    step -= 2 * Math.PI * Math.round(step / (2 * Math.PI));
    if (Math.abs(step) <= MAX_STEP_RADIANS) turns += step / (2 * Math.PI);
  }
  // A lap completes at one net turn the counted way. A full turn the wrong way is dropped, so it doesn't have to be
  // walked back.
  const sign = direction === 'counterclockwise' ? 1 : direction === 'clockwise' ? -1 : Math.sign(turns);
  while (sign !== 0 && turns * sign >= 1 - TOLERANCE) {
    laps++;
    turns -= sign;
  }
  while (direction !== 'either' && turns * sign <= -1 + TOLERANCE) turns += sign;
  return { laps, turns, bearing };
}

function progressOf(turns: number, direction: LapDirection): number {
  if (direction === 'either') return Math.abs(turns);
  return Math.max(0, direction === 'counterclockwise' ? turns : -turns);
}
