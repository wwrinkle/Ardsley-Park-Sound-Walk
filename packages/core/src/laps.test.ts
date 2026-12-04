import type { LngLat } from './geo';
import { parseLapSettings, trackLaps, type LapState } from './laps';
import { parseZoneData, zoneLevels, type DistancePoint } from './zones';

const CENTER: LngLat = [-75.151, 40.126];
const METERS_PER_DEGREE_LAT = 110_574;
const METERS_PER_DEGREE_LNG = 111_320 * Math.cos((CENTER[1] * Math.PI) / 180);

// `east` and `north` meters from the center.
function at(east: number, north = 0): LngLat {
  return [CENTER[0] + east / METERS_PER_DEGREE_LNG, CENTER[1] + north / METERS_PER_DEGREE_LAT];
}

// Positions every `every` meters walking north from `from` to `to` meters, `east` meters east of the center.
function north(from: number, to: number, every = 20, east = 0): LngLat[] {
  const out: LngLat[] = [];
  const step = to > from ? every : -every;
  for (let m = from; step > 0 ? m <= to + 1e-9 : m >= to - 1e-9; m += step) out.push(at(east, m));
  return out;
}

// A 0.002 x 0.002 degree square zone around the center (about 170 x 220 m).
const ZONE = {
  type: 'Feature',
  properties: { id: 'park' },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [-75.152, 40.125],
        [-75.15, 40.125],
        [-75.15, 40.127],
        [-75.152, 40.127],
        [-75.152, 40.125],
      ],
    ],
  },
};

// The park registers one point, "track": a lap point when `laps` is given, else a distance point.
const registered = (laps?: unknown) => [
  {
    id: 'park',
    name: 'Park',
    points: [
      laps === undefined
        ? { id: 'track', name: 'Track', kind: 'distance' as const }
        : { id: 'track', name: 'Track', kind: 'lap' as const, laps: laps as object },
    ],
  },
];

function parsePoint({ laps }: { laps?: unknown } = {}) {
  const TRACK = { type: 'Feature', properties: { id: 'track' }, geometry: { type: 'Point', coordinates: CENTER } };
  const { points, errors, geojson } = parseZoneData(
    { type: 'FeatureCollection', features: [ZONE, TRACK] },
    registered(laps),
  );
  return { point: points[0] as DistancePoint | undefined, errors, geojson };
}

// A lap point in the park, or with no zone one counted everywhere (the walk's points always have a zone; laps.ts
// supports both).
function lapPoint(laps: object, zone?: string): DistancePoint {
  const { point, errors } = parsePoint({ laps });
  expect(errors).toEqual([]);
  return { ...point!, zone: zone ?? null };
}

// Walks the positions and returns the last count.
function walk(point: DistancePoint, positions: LngLat[], state: ReadonlyMap<string, LapState> = new Map()) {
  const { zones } = parseZoneData({ type: 'FeatureCollection', features: [ZONE] }, registered());
  let result = { counts: [] as ReturnType<typeof trackLaps>['counts'], state: new Map(state) };
  for (const position of positions) {
    const inside = new Set(zoneLevels(position, zones).map(({ zone }) => zone.id));
    result = trackLaps(position, [point], inside, result.state);
  }
  return { ...result.counts[0], state: result.state };
}

describe('lap settings', () => {
  it('fills in defaults, and keeps them in the normalized GeoJSON', () => {
    const { point, geojson } = parsePoint({ laps: {} });
    expect(point!.laps).toEqual({ lengthM: 400, reset: 'never' });
    expect(geojson.features[1].properties).toMatchObject({ laps: point!.laps });
  });

  it('leaves laps out for a plain distance point', () => {
    const { point, geojson } = parsePoint({});
    expect(point!.laps).toBeNull();
    expect(geojson.features[1].properties).not.toHaveProperty('laps');
  });

  it.each([
    [{ laps: true }, 'laps must be an object'],
    [{ laps: { radius: 5 } }, 'unknown laps setting "radius"'],
    [{ laps: { lengthM: 0 } }, 'laps.lengthM must be a number of meters above 0'],
    [{ laps: { reset: 'always' } }, 'laps.reset must be one of never, zoneExit'],
  ])('rejects %j', (properties, message) => {
    const { point, errors } = parsePoint(properties);
    expect(point).toBeUndefined();
    expect(errors.join('\n')).toContain(`point "track" of zone "park": ${message}`);
  });

  it('needs a zone to reset on leaving it', () => {
    const problems: string[] = [];
    expect(parseLapSettings({ reset: 'zoneExit' }, null, problems)).toBeNull();
    expect(problems).toEqual(['laps.reset "zoneExit" needs the point to belong to a zone']);
  });
});

describe('trackLaps', () => {
  it('counts a lap per lengthM walked, with the progress of the next', () => {
    const point = lapPoint({ lengthM: 40 });
    expect(walk(point, north(-50, -15))).toMatchObject({ laps: 0, counting: true });
    const one = walk(point, north(-50, -10));
    expect(one.laps).toBe(1);
    expect(one.progress).toBeCloseTo(0);
    const twoAndAHalf = walk(point, north(-50, 50));
    expect(twoAndAHalf.laps).toBe(2);
    expect(twoAndAHalf.progress).toBeCloseTo(0.5);
  });

  it('counts sparse fixes as fully as frequent ones', () => {
    const point = lapPoint({ lengthM: 120 });
    expect(walk(point, north(-90, 90, 60)).laps).toBe(1);
    expect(walk(point, north(-90, 90, 60)).progress).toBeCloseTo(0.5);
    // Every 2 m: only the last few meters, short of a counted step, are missing.
    expect(walk(point, north(-90, 90, 2)).progress).toBeCloseTo(0.5, 1);
  });

  it('adds nothing for GPS wander while standing still', () => {
    const wander = Array.from({ length: 200 }, (_, i) => at(((i * 5) % 7) - 3, ((i * 3) % 7) - 3));
    expect(walk(lapPoint({}), wander)).toMatchObject({ laps: 0, progress: 0, counting: true });
  });

  it('ignores jumps', () => {
    // A moved pin, 160 m north, then walking on from there.
    const result = walk(lapPoint({ lengthM: 100 }), [at(0, -90), at(0, 70), ...north(70, 90)]);
    expect(result.progress).toBeCloseTo(0.2);
  });

  describe('a point belonging to a zone', () => {
    // 60 m walked, then out of the zone (200 m west of the center, over 100 m outside).
    const walkThenLeave = [...north(-90, -30), at(-200, 0)];

    it('counts only inside the zone', () => {
      expect(walk(lapPoint({}, 'park'), north(-90, 90, 20, -200))).toMatchObject({ laps: 0, counting: false });
    });

    it('keeps its laps and the lap in progress on leaving the zone, by default', () => {
      const result = walk(lapPoint({ lengthM: 40 }, 'park'), walkThenLeave);
      expect(result).toMatchObject({ laps: 1, counting: false });
      expect(result.progress).toBeCloseTo(0.5, 5);
    });

    it('carries the lap on from wherever the walker comes back in, without the way walked outside', () => {
      // Back in 60 m east of where they left, then 20 m more: 80 m, two laps of 40.
      const result = walk(lapPoint({ lengthM: 40 }, 'park'), [...walkThenLeave, ...north(0, 20, 20, 60)]);
      expect(result.laps).toBe(2);
      expect(result.progress).toBeCloseTo(0, 5);
    });

    it('starts again from 0 on leaving the zone with reset "zoneExit"', () => {
      const point = lapPoint({ lengthM: 40, reset: 'zoneExit' }, 'park');
      expect(walk(point, walkThenLeave)).toMatchObject({ laps: 0, progress: 0 });
    });
  });

  it('carries the count on through the returned state', () => {
    const point = lapPoint({ lengthM: 40 });
    const first = walk(point, north(-90, -30));
    expect(walk(point, north(-30, 10), first.state).laps).toBe(2);
  });
});
