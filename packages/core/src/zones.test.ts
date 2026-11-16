import { distanceToRingMeters, signedArea, type LngLat, type Ring } from './geo';
import {
  checkRegistered,
  formatZoneData,
  parseZoneData as parseWith,
  pointDistances,
  trackZoneLevels,
  zoneDataFile,
  zoneLevel,
  zoneLevels,
  type RegisteredZone,
} from './zones';

// The zones registered in code (the walk's are its behavior files, packages/walk).
const REGISTERED: RegisteredZone[] = ['test', 'outer', 'inner', 'lake'].map((id) => ({
  id,
  name: id[0].toUpperCase() + id.slice(1),
  points:
    id === 'test'
      ? [
          { id: 'bench', name: 'Bench', kind: 'distance' as const },
          { id: 'track', name: 'Track', kind: 'lap' as const, laps: { minRadius: 20 } },
        ]
      : [],
}));
const parseZoneData = (json: unknown) => parseWith(json, REGISTERED);

// A 0.002 x 0.002 degree square, counter-clockwise, near the walk.
const SQUARE: Ring = [
  [-75.152, 40.125],
  [-75.15, 40.125],
  [-75.15, 40.127],
  [-75.152, 40.127],
  [-75.152, 40.125],
];
const CENTER: LngLat = [-75.151, 40.126];
// A 0.001 x 0.001 degree square around the center, counter-clockwise (holes are turned clockwise on load).
const HOLE: Ring = [
  [-75.1515, 40.1255],
  [-75.1505, 40.1255],
  [-75.1505, 40.1265],
  [-75.1515, 40.1265],
  [-75.1515, 40.1255],
];

function collection(...features: object[]) {
  return { type: 'FeatureCollection', features };
}

function zone(properties: object, ring: unknown = SQUARE) {
  return {
    type: 'Feature',
    properties: { id: 'test', ...properties },
    geometry: { type: 'Polygon', coordinates: [ring] },
  };
}

function parseOne(properties: object, ring?: unknown) {
  return parseZoneData(collection(zone(properties, ring)));
}

describe('parseZoneData', () => {
  it('takes the name from the registration, and fills in a hard edge', () => {
    const { zones, errors } = parseOne({});
    expect(errors).toEqual([]);
    expect(zones[0]).toMatchObject({ id: 'test', name: 'Test', softEdge: 0 });
  });

  it('turns clockwise rings counter-clockwise', () => {
    const clockwise = [...SQUARE].reverse();
    const { zones, geojson } = parseOne({}, clockwise);
    expect(signedArea(zones[0].ring)).toBeGreaterThan(0);
    expect(signedArea(geojson.features[0].geometry.coordinates[0] as Ring)).toBeGreaterThan(0);
  });

  it.each([
    [{ id: 'pond' }, 'no behavior is registered for this zone (registered: test, outer, inner, lake)'],
    [{ behavior: 'droneSwell' }, 'unknown property "behavior" (zones take id, softEdge)'],
    [{ id: 'Not An Id' }, 'id must be lowercase words joined by hyphens'],
    [{ softEdge: -5 }, 'softEdge must be a number of meters'],
  ])('rejects %j', (properties, message) => {
    const { zones, errors } = parseOne(properties);
    expect(zones).toEqual([]);
    expect(errors.join('\n')).toContain(message);
  });

  it('rejects open rings, holes outside the outline and non-polygons', () => {
    expect(parseOne({}, SQUARE.slice(0, 4)).errors.join()).toContain('outline must be closed');
    const outside = {
      ...zone({}),
      geometry: { type: 'Polygon', coordinates: [SQUARE, [...HOLE.map(([x, y]) => [x + 0.0015, y])]] },
    };
    expect(parseZoneData(collection(outside)).errors.join()).toContain('hole 1 must be inside the outline');
    const open = { ...zone({}), geometry: { type: 'Polygon', coordinates: [SQUARE, HOLE.slice(0, 3)] } };
    expect(parseZoneData(collection(open)).errors.join()).toContain('hole 1 must be closed');
    const line = { ...zone({}), geometry: { type: 'LineString', coordinates: [CENTER, [-75.15, 40.126]] } };
    expect(parseZoneData(collection(line)).errors.join()).toContain('must be a Polygon (a zone) or a Point');
  });

  it('rejects duplicate ids but keeps the first zone', () => {
    const { zones, errors } = parseZoneData(collection(zone({}), zone({})));
    expect(zones).toHaveLength(1);
    expect(errors).toEqual(['zone "test" (features[1]): duplicate id "test"']);
  });

  it('names the zone in each error', () => {
    expect(parseOne({ id: 'lake', softEdge: -1 }).errors[0]).toMatch(/^zone "lake" \(features\[0\]\): /);
  });
});

describe('holes', () => {
  const donut = (properties: object = {}) =>
    parseZoneData(collection({ ...zone(properties), geometry: { type: 'Polygon', coordinates: [SQUARE, HOLE] } }))
      .zones[0];
  const metersPerDegreeLng = 111_320 * Math.cos((40.126 * Math.PI) / 180);

  it('turns holes clockwise, and keeps them in the normalized GeoJSON', () => {
    const { zones, geojson } = parseZoneData(
      collection({ ...zone({}), geometry: { type: 'Polygon', coordinates: [SQUARE, HOLE] } }),
    );
    expect(zones[0].holes).toHaveLength(1);
    expect(signedArea(zones[0].holes[0])).toBeLessThan(0);
    expect(geojson.features[0].geometry.coordinates).toHaveLength(2);
  });

  it('are outside the zone', () => {
    const zone = donut();
    expect(zoneLevel(CENTER, zone)).toBe(0);
    // Between the hole's west edge and the zone's.
    expect(zoneLevel([-75.1518, 40.126], zone)).toBe(1);
  });

  it('are an edge a soft edge ramps from', () => {
    const zone = donut({ softEdge: 40 });
    // 20 m west of the hole's west edge: about 23 m from the zone's, so the hole's edge is nearer.
    const point: LngLat = [-75.1515 - 20 / metersPerDegreeLng, 40.126];
    expect(zoneLevel(point, zone)).toBeCloseTo(0.5, 2);
  });

  it('switch a zone off with the same dead band as its outline', () => {
    const zone = donut();
    const start = trackZoneLevels([-75.1518, 40.126], [zone], new Set(), 4);
    expect(start.levels).toHaveLength(1);
    // 2 m into the hole: still on (inside the band); then well in: off.
    const inHole: LngLat = [-75.1515 + 2 / metersPerDegreeLng, 40.126];
    expect(trackZoneLevels(inHole, [zone], start.inside, 4).levels).toHaveLength(1);
    expect(trackZoneLevels(CENTER, [zone], start.inside, 4).levels).toHaveLength(0);
  });
});

describe('formatZoneData', () => {
  it('writes holes after the outline, keeping one corner per line', () => {
    const { zones } = parseZoneData(
      collection({ ...zone({}), geometry: { type: 'Polygon', coordinates: [SQUARE, HOLE] } }),
    );
    const text = formatZoneData(zoneDataFile(zones, []));
    expect(text).toContain('     [-75.152, 40.125]\n   ], [\n     [-75.1515, 40.1255],\n');
    expect(parseZoneData(JSON.parse(text)).zones).toEqual(zones);
  });

  it('writes a file that parses back to the same zones and points', () => {
    const { zones, points } = parseZoneData(
      collection(
        zone({ softEdge: 12 }),
        { type: 'Feature', properties: { id: 'track' }, geometry: { type: 'Point', coordinates: CENTER } },
        {
          type: 'Feature',
          properties: { id: 'bench' },
          geometry: { type: 'Point', coordinates: [-75.1500001, 40.1260004] },
        },
      ),
    );
    const text = formatZoneData(zoneDataFile(zones, points));
    const again = parseZoneData(JSON.parse(text));
    expect(again.errors).toEqual([]);
    expect(again.zones).toEqual(zones);
    expect(again.points.map((p) => [p.id, p.zone, p.laps?.minRadius, p.position])).toEqual([
      ['track', 'test', 20, CENTER],
      ['bench', 'test', undefined, [-75.15, 40.126]],
    ]);
    // One corner per line; names, zones and lap settings left to the registration.
    expect(text).toContain('"properties": {"id": "test", "softEdge": 12}');
    expect(text).toContain('"properties": {"id": "track"},');
    expect(text).toContain('\n     [-75.152, 40.125],\n');
  });
});

describe('distanceToRingMeters', () => {
  it('measures to the nearest edge in meters', () => {
    // The center is 0.001 degrees from every edge: about 110.6 m north and south, but only about 85 m east and west,
    // since a degree of longitude is shorter at 40 degrees north. The nearest edge is east or west.
    const toEastWest = 0.001 * 111_320 * Math.cos((40.126 * Math.PI) / 180);
    expect(distanceToRingMeters(CENTER, SQUARE)).toBeCloseTo(toEastWest, 0);
  });
});

describe('zoneLevel', () => {
  const [hard] = parseOne({}).zones;
  const [soft] = parseOne({ softEdge: 40 }).zones;
  // 20 m inside the west edge, on the center line.
  const metersPerDegreeLng = 111_320 * Math.cos((40.126 * Math.PI) / 180);
  const twentyMetersIn: LngLat = [-75.152 + 20 / metersPerDegreeLng, 40.126];

  it('is 0 outside a zone', () => {
    expect(zoneLevel([-75.16, 40.126], hard)).toBe(0);
    expect(zoneLevel([-75.16, 40.126], soft)).toBe(0);
  });

  it('is 1 anywhere inside a hard-edged zone', () => {
    expect(zoneLevel(twentyMetersIn, hard)).toBe(1);
    expect(zoneLevel(CENTER, hard)).toBe(1);
  });

  it('ramps across a soft edge', () => {
    expect(zoneLevel(twentyMetersIn, soft)).toBeCloseTo(0.5, 2);
    expect(zoneLevel(CENTER, soft)).toBe(1);
  });
});

describe('points', () => {
  function point(id: string, coordinates: unknown = CENTER) {
    return { type: 'Feature', properties: { id }, geometry: { type: 'Point', coordinates } };
  }

  it('takes the name, zone and lap settings from the registration', () => {
    const { points, errors, geojson } = parseZoneData(collection(zone({}), point('bench'), point('track')));
    expect(errors).toEqual([]);
    expect(points.map((p) => [p.id, p.name, p.zone, p.laps?.minRadius ?? null])).toEqual([
      ['bench', 'Bench', 'test', null],
      ['track', 'Track', 'test', 20],
    ]);
    expect(geojson.features.map((f) => f.geometry.type)).toEqual(['Polygon', 'Point', 'Point']);
  });

  it("places a point whose zone isn't placed", () => {
    expect(parseZoneData(collection(point('bench'))).points.map((p) => p.id)).toEqual(['bench']);
  });

  it.each([
    [point('lake-gate'), 'point "lake-gate" (features[1]): no zone registers this point'],
    [point('test'), 'point "test" (features[1]): no zone registers this point'],
    [{ ...point('bench'), properties: { id: 'bench', name: 'Bench' } }, 'unknown property "name" (points take id)'],
    [point('bench', [200, 40]), 'point must be a [longitude, latitude] position'],
  ])('rejects %j', (feature, message) => {
    const { points, errors } = parseZoneData(collection(zone({}), feature));
    expect(points).toEqual([]);
    expect(errors.join('\n')).toContain(message);
  });

  it('rejects a point placed twice', () => {
    const { points, errors } = parseZoneData(collection(point('bench'), point('bench')));
    expect(points).toHaveLength(1);
    expect(errors).toEqual(['point "bench" (features[1]): duplicate id "bench"']);
  });

  it('measures the distance to every point, in meters', () => {
    // 0.001 degrees of latitude north of the center: about 110.6 m.
    const { points } = parseZoneData(collection(point('bench', [-75.151, 40.127]), point('track')));
    const distances = pointDistances(CENTER, points).map(({ point: p, meters }) => [p.id, Math.round(meters)]);
    expect(distances).toEqual([
      ['bench', 111],
      ['track', 0],
    ]);
  });
});

describe('checkRegistered', () => {
  it('passes the test registration', () => {
    expect(checkRegistered(REGISTERED)).toEqual([]);
  });

  it('finds bad and shared ids, and invalid lap settings', () => {
    const problems = checkRegistered([
      {
        id: 'a',
        name: 'A',
        points: [
          { id: 'Gate', name: 'Gate', kind: 'distance' },
          { id: 'b', name: 'B', kind: 'distance' },
        ],
      },
      { id: 'b', name: 'B', points: [{ id: 'loop', name: 'Loop', kind: 'lap', laps: { minRadius: -1 } }] },
    ]);
    expect(problems).toEqual([
      'point "Gate" of zone "a": id must be lowercase words joined by hyphens',
      'zone "b": id "b" is registered twice (zones and points share ids)',
      'point "loop" of zone "b": laps.minRadius must be a number of meters, 0 or more, got -1',
    ]);
  });
});

describe('zoneLevels', () => {
  it('layers every zone containing the point', () => {
    const inner: Ring = [
      [-75.1512, 40.1258],
      [-75.1508, 40.1258],
      [-75.1508, 40.1262],
      [-75.1512, 40.1262],
      [-75.1512, 40.1258],
    ];
    const { zones } = parseZoneData(collection(zone({ id: 'outer' }), zone({ id: 'inner' }, inner)));
    expect(zoneLevels(CENTER, zones).map(({ zone: z }) => z.id)).toEqual(['outer', 'inner']);
    expect(zoneLevels([-75.1515, 40.1265], zones).map(({ zone: z }) => z.id)).toEqual(['outer']);
  });
});

describe('trackZoneLevels', () => {
  const [hard] = parseOne({}).zones;
  const [soft] = parseOne({ softEdge: 40 }).zones;
  const metersPerDegreeLng = 111_320 * Math.cos((40.126 * Math.PI) / 180);
  // On the center line, `meters` inside the west edge (negative: outside it).
  const at = (meters: number): LngLat => [-75.152 + meters / metersPerDegreeLng, 40.126];

  function walk(zone: typeof hard, path: number[], hysteresis = 4) {
    let inside: ReadonlySet<string> = new Set();
    return path.map((meters) => {
      const result = trackZoneLevels(at(meters), [zone], inside, hysteresis);
      inside = result.inside;
      return result.levels.length > 0 ? Number(result.levels[0].level.toFixed(2)) : 0;
    });
  }

  it('ignores jitter across a hard edge', () => {
    // Wander 3 m either side of the edge, go 5 m in, wander again, go 5 m out.
    expect(walk(hard, [-3, 2, -1, 3, 5, -3, 1, -2, 3, -5, 2])).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0]);
  });

  it('matches zoneLevels with no hysteresis', () => {
    expect(walk(hard, [-1, 1, -1], 0)).toEqual([0, 1, 0]);
  });

  it('keeps a soft edge ramp', () => {
    expect(walk(soft, [2, 10, 20, 2, -2, -10])).toEqual([0, 0.25, 0.5, 0.05, 0, 0]);
  });

  it('starts inside a zone the walker is already deep in', () => {
    expect(trackZoneLevels(CENTER, [hard], new Set(), 4).inside).toEqual(new Set(['test']));
  });
});
