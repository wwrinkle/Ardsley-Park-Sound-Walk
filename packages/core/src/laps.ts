// Lap counting at a lap point: how many laps the walker has walked, for patterns that build up the more laps are
// walked (a track round a field, a loop path).
//
// A lap is a distance walked, not a turn around the point: every meter walked where the point counts adds to the lap
// in progress, and a lap completes every `lengthM`. So the walker can leave the track and come back in anywhere (at
// another place on it, across a corner) and carry on with the same lap, and sparse GPS fixes (a locked phone's) count
// as fully as frequent ones: only the distance between them matters.
//
// A point counts laps when its zone registers it as a lap point, with these settings (every field optional):
//   lengthM    meters walked per lap (default 400): the loop's length, measured along its path.
//   reset      "never" (the default) or "zoneExit", only for a point belonging to a zone: whether leaving the zone
//              sets its lap count back to 0.
// A point belonging to a zone counts only while the walker is in that zone. Leaving it pauses the lap in progress:
// what was walked is kept, and counting picks up again on return from wherever the walker comes back in, but the
// distance walked outside doesn't count. A global point counts everywhere.
//
// GPS wanders a few meters even standing still, so a step counts only once the walker is MIN_STEP_M from where the
// last counted step ended; a step longer than MAX_STEP_M is a jump (a moved pin, a wild fix), not walking.
import { distanceMeters, type LngLat } from './geo';
import type { DistancePoint } from './zones';

export const LAP_RESETS = ['never', 'zoneExit'] as const;

export type LapReset = (typeof LAP_RESETS)[number];

export type LapSettings = {
  lengthM: number;
  reset: LapReset;
};

export const LAP_DEFAULTS: LapSettings = { lengthM: 400, reset: 'never' };

// Steps shorter than this are GPS wander, so the walker has to get this far from the last counted position for a step
// to count. Along a track's bends a 10 m chord is a fraction of a percent shorter than the path.
export const MIN_STEP_M = 10;
// Longer steps are jumps. A locked phone may report a fix only every 30 s or more: at a brisk walk, about 60 m.
export const MAX_STEP_M = 150;

// Rounding in the summed steps, so a lap walked counts as one.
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
  const { lengthM, reset } = settings;
  if (typeof lengthM !== 'number' || !Number.isFinite(lengthM) || lengthM <= 0) {
    problems.push(`laps.lengthM must be a number of meters above 0, got ${JSON.stringify(lengthM)}`);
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
  // Meters walked of the lap in progress.
  meters: number;
  // Where the last counted step ended, or null when the walker wasn't being counted there (the next counted position
  // starts afresh from itself).
  anchor: LngLat | null;
};

export type LapCount = {
  point: DistancePoint;
  // Completed laps.
  laps: number;
  // How far through the lap in progress, 0 to 1.
  progress: number;
  // Whether the walker is where laps are counted (in the point's zone).
  counting: boolean;
};

const START: LapState = { laps: 0, meters: 0, anchor: null };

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
      progress: Math.min(1, Math.max(0, s.meters / settings.lengthM)),
      counting: s.anchor !== null,
    });
  }
  return { counts, state: next };
}

function stepLaps(
  position: LngLat,
  point: DistancePoint,
  { lengthM, reset }: LapSettings,
  insideZones: ReadonlySet<string>,
  prev: LapState,
): LapState {
  // Out of the zone: paused, keeping the lap in progress (or everything, with reset "zoneExit", starts again).
  if (point.zone !== null && !insideZones.has(point.zone)) {
    return reset === 'zoneExit' ? START : { laps: prev.laps, meters: prev.meters, anchor: null };
  }
  if (prev.anchor === null) return { laps: prev.laps, meters: prev.meters, anchor: position };
  const step = distanceMeters(prev.anchor, position);
  if (step < MIN_STEP_M) return prev;
  if (step > MAX_STEP_M) return { laps: prev.laps, meters: prev.meters, anchor: position };
  let { laps, meters } = prev;
  meters += step;
  while (meters >= lengthM - TOLERANCE) {
    laps++;
    meters = Math.max(0, meters - lengthM);
  }
  return { laps, meters, anchor: position };
}
