import zoneDataFile from '../../../walk-data/zone-data.json';
import { distanceToRingMetres, signedArea, type LngLat, type Ring } from './geo';
import { parseZoneData, pointDistances, zoneLevel, zoneLevels } from './zones';

// A 0.002 x 0.002 degree square, counter-clockwise, near the walk.
const SQUARE: Ring = [
  [-75.152, 40.125],
  [-75.15, 40.125],
  [-75.15, 40.127],
  [-75.152, 40.127],
  [-75.152, 40.125],
];
const CENTRE: LngLat = [-75.151, 40.126];

function collection(...features: object[]) {
  return { type: 'FeatureCollection', features };
}

function zone(properties: object, ring: unknown = SQUARE) {
  return {
    type: 'Feature',
    properties: { id: 'test', name: 'Test', behaviour: 'testBeat', ...properties },
    geometry: { type: 'Polygon', coordinates: [ring] },
  };
}

function parseOne(properties: object, ring?: unknown) {
  return parseZoneData(collection(zone(properties, ring)));
}

describe('walk-data/zone-data.json', () => {
  it('is valid against the schema and behaviour registry', () => {
    expect(parseZoneData(zoneDataFile).errors).toEqual([]);
  });
});

describe('parseZoneData', () => {
  it('fills in parameter defaults and a hard edge', () => {
    const { zones, errors } = parseOne({});
    expect(errors).toEqual([]);
    expect(zones[0]).toMatchObject({ params: { gain: 0.8 }, softEdge: 0 });
  });

  it('turns clockwise rings counter-clockwise', () => {
    const clockwise = [...SQUARE].reverse();
    const { zones, geojson } = parseOne({}, clockwise);
    expect(signedArea(zones[0].ring)).toBeGreaterThan(0);
    expect(signedArea(geojson.features[0].geometry.coordinates[0] as Ring)).toBeGreaterThan(0);
  });

  it.each([
    [{ behaviour: 'nope' }, 'unknown behaviour "nope"'],
    [{ params: { gain: 2 } }, 'param "gain" must be a number from 0 to 1'],
    [{ params: { volume: 1 } }, 'unknown param "volume"'],
    [{ behaviour: 'droneSwell', params: { root: 'h' } }, 'param "root" must be one of'],
    [{ id: 'Not An Id' }, 'id must be lowercase words joined by hyphens'],
    [{ name: '' }, 'name must be a non-empty string'],
    [{ softEdge: -5 }, 'softEdge must be a number of metres'],
  ])('rejects %j', (properties, message) => {
    const { zones, errors } = parseOne(properties);
    expect(zones).toEqual([]);
    expect(errors.join('\n')).toContain(message);
  });

  it('rejects open rings, holes and non-polygons', () => {
    expect(parseOne({}, SQUARE.slice(0, 4)).errors.join()).toContain('ring must be closed');
    const withHole = { ...zone({}), geometry: { type: 'Polygon', coordinates: [SQUARE, SQUARE] } };
    expect(parseZoneData(collection(withHole)).errors.join()).toContain('holes are not supported');
    const line = { ...zone({}), geometry: { type: 'LineString', coordinates: [CENTRE, [-75.15, 40.126]] } };
    expect(parseZoneData(collection(line)).errors.join()).toContain('must be a Polygon (a zone) or a Point');
  });

  it('rejects duplicate ids but keeps the first zone', () => {
    const { zones, errors } = parseZoneData(collection(zone({}), zone({})));
    expect(zones).toHaveLength(1);
    expect(errors).toEqual(['zone "test" (features[1]): duplicate id "test"']);
  });

  it('names the zone in each error', () => {
    expect(parseOne({ id: 'lake', behaviour: 'nope' }).errors[0]).toMatch(/^zone "lake" \(features\[0\]\): /);
  });
});

describe('distanceToRingMetres', () => {
  it('measures to the nearest edge in metres', () => {
    // The centre is 0.001 degrees from every edge: about 110.6 m north and south, but only about 85 m east and west,
    // since a degree of longitude is shorter at 40 degrees north. The nearest edge is east or west.
    const toEastWest = 0.001 * 111_320 * Math.cos((40.126 * Math.PI) / 180);
    expect(distanceToRingMetres(CENTRE, SQUARE)).toBeCloseTo(toEastWest, 0);
  });
});

describe('zoneLevel', () => {
  const [hard] = parseOne({}).zones;
  const [soft] = parseOne({ softEdge: 40 }).zones;
  // 20 m inside the west edge, on the centre line.
  const metresPerDegreeLng = 111_320 * Math.cos((40.126 * Math.PI) / 180);
  const twentyMetresIn: LngLat = [-75.152 + 20 / metresPerDegreeLng, 40.126];

  it('is 0 outside a zone', () => {
    expect(zoneLevel([-75.16, 40.126], hard)).toBe(0);
    expect(zoneLevel([-75.16, 40.126], soft)).toBe(0);
  });

  it('is 1 anywhere inside a hard-edged zone', () => {
    expect(zoneLevel(twentyMetresIn, hard)).toBe(1);
    expect(zoneLevel(CENTRE, hard)).toBe(1);
  });

  it('ramps across a soft edge', () => {
    expect(zoneLevel(twentyMetresIn, soft)).toBeCloseTo(0.5, 2);
    expect(zoneLevel(CENTRE, soft)).toBe(1);
  });
});

describe('distance points', () => {
  function point(properties: object, coordinates: unknown = CENTRE) {
    return {
      type: 'Feature',
      properties: { id: 'bench', name: 'Bench', ...properties },
      geometry: { type: 'Point', coordinates },
    };
  }

  it('parses global points and points belonging to a zone', () => {
    const { points, errors, geojson } = parseZoneData(collection(zone({}), point({}), point({ id: 'gate', zone: 'test' })));
    expect(errors).toEqual([]);
    expect(points.map((p) => [p.id, p.zone])).toEqual([
      ['bench', null],
      ['gate', 'test'],
    ]);
    expect(geojson.features.map((f) => f.geometry.type)).toEqual(['Polygon', 'Point', 'Point']);
  });

  it.each([
    [point({ zone: 'lake' }), 'point "bench" (features[1]): zone "lake" is not a zone in this file'],
    [point({ id: 'test' }), 'point "test" (features[1]): duplicate id "test"'],
    [point({ radius: 10 }), 'unknown property "radius"'],
    [point({}, [200, 40]), 'point must be a [longitude, latitude] position'],
  ])('rejects %j', (feature, message) => {
    const { points, errors } = parseZoneData(collection(zone({}), feature));
    expect(points).toEqual([]);
    expect(errors.join('\n')).toContain(message);
  });

  it('rejects a point whose zone has errors', () => {
    const { errors } = parseZoneData(collection(zone({ behaviour: 'nope' }), point({ zone: 'test' })));
    expect(errors.join('\n')).toContain('zone "test" is not a zone in this file');
  });

  it('measures the distance to every point, in metres', () => {
    // 0.001 degrees of latitude north of the centre: about 110.6 m.
    const { points } = parseZoneData(collection(point({}, [-75.151, 40.127]), point({ id: 'here' })));
    const distances = pointDistances(CENTRE, points).map(({ point: p, metres }) => [p.id, Math.round(metres)]);
    expect(distances).toEqual([
      ['bench', 111],
      ['here', 0],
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
    expect(zoneLevels(CENTRE, zones).map(({ zone: z }) => z.id)).toEqual(['outer', 'inner']);
    expect(zoneLevels([-75.1515, 40.1265], zones).map(({ zone: z }) => z.id)).toEqual(['outer']);
  });
});
