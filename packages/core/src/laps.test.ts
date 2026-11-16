import type { LngLat } from './geo';
import { parseLapSettings, trackLaps, type LapState } from './laps';
import { parseZoneData, zoneLevels, type DistancePoint } from './zones';

const CENTER: LngLat = [-75.151, 40.126];
const METERS_PER_DEGREE_LAT = 110_574;
const METERS_PER_DEGREE_LNG = 111_320 * Math.cos((CENTER[1] * Math.PI) / 180);

// `meters` from the center at `degrees` counterclockwise from east.
function around(degrees: number, meters = 50): LngLat {
  const a = (degrees * Math.PI) / 180;
  return [
    CENTER[0] + (meters * Math.cos(a)) / METERS_PER_DEGREE_LNG,
    CENTER[1] + (meters * Math.sin(a)) / METERS_PER_DEGREE_LAT,
  ];
}

// Positions every 10 degrees from `from` to `to` (either way round).
function arc(from: number, to: number, meters = 50): LngLat[] {
  const step = to > from ? 10 : -10;
  const out: LngLat[] = [];
  for (let d = from; step > 0 ? d <= to : d >= to; d += step) out.push(around(d, meters));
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
    expect(point!.laps).toEqual({ minRadius: 15, maxRadius: null, direction: 'either', reset: 'never' });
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
    [{ laps: { minRadius: -1 } }, 'laps.minRadius must be a number of meters'],
    [{ laps: { minRadius: 20, maxRadius: 10 } }, 'laps.maxRadius must be null or a number of meters above minRadius'],
    [{ laps: { direction: 'left' } }, 'laps.direction must be one of either, clockwise, counterclockwise'],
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
  it('counts a lap per full turn either way round, with the progress of the next', () => {
    const point = lapPoint({});
    expect(walk(point, arc(0, 350))).toMatchObject({ laps: 0, counting: true });
    const one = walk(point, arc(0, 360));
    expect(one.laps).toBe(1);
    expect(one.progress).toBeCloseTo(0);
    const twoAndAQuarter = walk(point, arc(0, 810));
    expect(twoAndAQuarter.laps).toBe(2);
    expect(twoAndAQuarter.progress).toBeCloseTo(0.25);
    expect(walk(point, arc(0, -720)).laps).toBe(2);
  });

  it('follows any shape round the point, not a circle', () => {
    const point = lapPoint({});
    // A lopsided loop: 30 m out on one side, 120 m on the other.
    const loop = Array.from({ length: 37 }, (_, i) => around(i * 10, i < 18 ? 30 : 120));
    expect(walk(point, loop).laps).toBe(1);
  });

  it('adds nothing for wandering back and forth', () => {
    const point = lapPoint({});
    const back = [...arc(0, 300), ...arc(300, 0), ...arc(0, 300)];
    expect(walk(point, back)).toMatchObject({ laps: 0 });
    expect(walk(point, back).progress).toBeCloseTo(300 / 360);
  });

  it('counts only the configured direction, and drops a full wrong-way turn', () => {
    const counterclockwise = lapPoint({ direction: 'counterclockwise' });
    expect(walk(counterclockwise, arc(0, -720)).laps).toBe(0);
    // After two wrong-way turns, one right-way turn is a lap: the wrong way doesn't pile up.
    expect(walk(counterclockwise, [...arc(0, -720), ...arc(-720, -360)]).laps).toBe(1);
    expect(walk(lapPoint({ direction: 'clockwise' }), arc(0, -360)).laps).toBe(1);
  });

  it('drops the lap in progress inside minRadius', () => {
    const point = lapPoint({ minRadius: 15 });
    // Half a lap, a cut through the middle back to the start, and the same half again: not a lap.
    const cut = [...arc(0, 180), around(180, 10), around(0, 10), ...arc(0, 180)];
    const result = walk(point, cut);
    expect(result.laps).toBe(0);
    expect(result.progress).toBeCloseTo(0.5);
    expect(walk(point, [around(90, 5)]).counting).toBe(false);
  });

  it('ignores jumps', () => {
    // A tapped pin a third of the way round, then back: not a lap in either direction.
    expect(walk(lapPoint({}), [around(0), around(120), around(240), around(360)]).laps).toBe(0);
  });

  it('drops the lap in progress beyond maxRadius and keeps completed laps', () => {
    const point = lapPoint({ maxRadius: 80 });
    const result = walk(point, [...arc(0, 540), around(180, 100)]);
    expect(result).toMatchObject({ laps: 1, progress: 0, counting: false });
  });

  describe('a point belonging to a zone', () => {
    // A lap and a half, out of the zone (200 m west of the point, over 100 m outside) and back.
    const lapThenLeave = [...arc(0, 540), around(180, 200), around(180, 50)];

    it('counts only inside the zone', () => {
      expect(walk(lapPoint({}, 'park'), [around(0, 200), around(90, 200)])).toMatchObject({ laps: 0, counting: false });
    });

    it('keeps its laps, and pauses the lap in progress, on leaving the zone by default', () => {
      const result = walk(lapPoint({}, 'park'), lapThenLeave);
      expect(result).toMatchObject({ laps: 1, counting: true });
      expect(result.progress).toBeCloseTo(0.5, 5);
    });

    it('finishes a paused lap on return', () => {
      const result = walk(lapPoint({}, 'park'), [...lapThenLeave, ...arc(180, 360)]);
      expect(result.laps).toBe(2);
      expect(result.progress).toBeCloseTo(0, 5);
    });

    it("doesn't count the way round walked outside the zone", () => {
      // Out at 180 degrees, back in at 270: the quarter turn outside is lost, so the lap stands at 3/4, not 1.
      const result = walk(lapPoint({}, 'park'), [...arc(0, 180), around(180, 200), around(270, 50), ...arc(270, 360)]);
      expect(result.laps).toBe(0);
      expect(result.progress).toBeCloseTo(0.75, 5);
    });

    it('starts again from 0 on leaving the zone with reset "zoneExit"', () => {
      const point = lapPoint({ reset: 'zoneExit' }, 'park');
      expect(walk(point, lapThenLeave)).toMatchObject({ laps: 0, progress: 0 });
    });
  });

  it('carries the count on through the returned state', () => {
    const point = lapPoint({});
    const first = walk(point, arc(0, 540));
    expect(walk(point, arc(540, 720), first.state).laps).toBe(2);
  });
});
