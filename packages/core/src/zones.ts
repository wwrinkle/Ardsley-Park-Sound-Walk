// The walk's zones and their distance and lap points, placed by walk-data/zone-data.json: a GeoJSON FeatureCollection.
// The admin writes it (formatZoneData).
//
// The zones and points themselves are code: each zone is a behavior folder in packages/walk/src/behaviors/, registered
// with its id, name and points (RegisteredZone). The file only places them.
//
// A Polygon feature is a registered zone's area: its outline, then any holes (areas cut out of it, such as the fields
// inside a running track; each inside the outline):
//   properties.id        the registered zone's id (lowercase words joined by hyphens, "ardsley-park")
//   properties.softEdge  meters (default 0). 0 is a hard edge: full level inside, silent outside. Above 0, the level
//                        ramps from 0 at the edge (the outline's or a hole's) to full that far inside it.
// A registered zone without a polygon isn't on the map yet, and doesn't play. Zones may overlap: every zone containing
// the walker plays at its own level (zoneLevels).
//
// A Point feature is where a registered point is:
//   properties.id        the registered point's id
// The walker's distance to every placed point is always calculated (pointDistances); a lap point also counts laps
// (laps.ts). A registered point without a position isn't on the map yet, and has no distance.
import type { Feature, FeatureCollection, Point, Polygon } from 'geojson';
import {
  bearingDeg,
  distanceMeters,
  distanceToRingMeters,
  isInsidePolygon,
  signedArea,
  type LngLat,
  type Ring,
} from './geo';
import { parseLapSettings, type LapSettings } from './laps';

// A point registered by a zone: a distance point, or a lap point with its settings (missing ones take LAP_DEFAULTS).
export type RegisteredPoint =
  | { id: string; name: string; kind: 'distance' }
  | { id: string; name: string; kind: 'lap'; laps?: Partial<LapSettings> };

// A zone registered in code (a behavior file) with its points: parseZoneData places these.
export type RegisteredZone = { id: string; name: string; points?: readonly RegisteredPoint[] };

export type Zone = {
  id: string;
  // From the registration, not the file.
  name: string;
  softEdge: number;
  // The outline: closed and counter-clockwise, whatever order the file had.
  ring: Ring;
  // Areas cut out of it, each inside the outline: closed and clockwise.
  holes: Ring[];
};

export type DistancePoint = {
  id: string;
  name: string;
  // The zone that registered it. (Null, a point counted everywhere, is only used by laps.ts's own tests.)
  zone: string | null;
  // Lap counting around the point (trackLaps), or null for a distance point.
  laps: LapSettings | null;
  position: LngLat;
};

export type ZoneProperties = Omit<Zone, 'ring' | 'holes'>;
// `laps` is left out for a point that doesn't count laps.
export type DistancePointProperties = Omit<DistancePoint, 'position' | 'laps'> & { laps?: LapSettings };

export type ZoneDataGeoJSON = FeatureCollection<Polygon | Point, ZoneProperties | DistancePointProperties>;

export type ParsedZoneData = {
  zones: Zone[];
  points: DistancePoint[];
  // The valid zones and points as GeoJSON again, normalized (registered names and settings filled in, rings
  // counter-clockwise), for the map.
  geojson: ZoneDataGeoJSON;
  // One line per problem, the registration's first (checkRegistered). Features with errors are left out of zones,
  // points and geojson.
  errors: string[];
};

export const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// Every registered point with its zone and lap settings filled in (position left out); a point whose settings are
// invalid is left out, and the problem reported.
function registeredPoints(registered: readonly RegisteredZone[], problems: string[]) {
  const points: Omit<DistancePoint, 'position'>[] = [];
  for (const zone of registered) {
    for (const point of zone.points ?? []) {
      let laps: LapSettings | null = null;
      if (point.kind === 'lap') {
        const found: string[] = [];
        laps = parseLapSettings(point.laps ?? {}, zone.id, found);
        problems.push(...found.map((p) => `point "${point.id}" of zone "${zone.id}": ${p}`));
        if (!laps) continue;
      }
      points.push({ id: point.id, name: point.name, zone: zone.id, laps });
    }
  }
  return points;
}

// Problems with the registration itself (the behavior files): ids that aren't lowercase words joined by hyphens, an
// id used twice (zones and points share one set), invalid lap settings.
export function checkRegistered(registered: readonly RegisteredZone[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const check = (id: string, what: string) => {
    if (!ID_PATTERN.test(id)) problems.push(`${what}: id must be lowercase words joined by hyphens`);
    if (seen.has(id)) problems.push(`${what}: id "${id}" is registered twice (zones and points share ids)`);
    seen.add(id);
  };
  for (const zone of registered) {
    check(zone.id, `zone "${zone.id}"`);
    for (const point of zone.points ?? []) check(point.id, `point "${point.id}" of zone "${zone.id}"`);
  }
  registeredPoints(registered, problems);
  return problems;
}

export function parseZoneData(json: unknown, registered: readonly RegisteredZone[]): ParsedZoneData {
  const errors: string[] = checkRegistered(registered);
  const zones: Zone[] = [];
  const points: DistancePoint[] = [];
  if (!isObject(json) || json.type !== 'FeatureCollection' || !Array.isArray(json.features)) {
    return { zones, points, geojson: toGeoJSON(zones, points), errors: [...errors, 'not a GeoJSON FeatureCollection'] };
  }
  const known = registeredPoints(registered, []);
  const seen = new Set<string>();
  json.features.forEach((feature: unknown, i: number) => {
    const isPoint = isObject(feature) && isObject(feature.geometry) && feature.geometry.type === 'Point';
    const id = isObject(feature) && isObject(feature.properties) ? feature.properties.id : undefined;
    const where = typeof id === 'string' ? `${isPoint ? 'point' : 'zone'} "${id}" (features[${i}])` : `features[${i}]`;
    const problems: string[] = [];
    const parsed = isPoint ? parsePoint(feature, known, problems) : parseZone(feature, registered, problems);
    if (parsed && seen.has(parsed.id)) problems.push(`duplicate id "${parsed.id}"`);
    if (parsed) seen.add(parsed.id);
    if (problems.length > 0 || !parsed) {
      errors.push(...problems.map((p) => `${where}: ${p}`));
    } else if ('ring' in parsed) {
      zones.push(parsed);
    } else {
      points.push(parsed);
    }
  });
  return { zones, points, geojson: toGeoJSON(zones, points), errors };
}

function parseId(p: Record<string, unknown>, problems: string[]): string {
  const { id } = p;
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    problems.push(`id must be lowercase words joined by hyphens, got ${JSON.stringify(id)}`);
  }
  return id as string;
}

function checkKeys(p: Record<string, unknown>, known: string[], what: string, problems: string[]) {
  for (const key of Object.keys(p)) {
    if (!known.includes(key)) problems.push(`unknown property "${key}" (${what} take ${known.join(', ')})`);
  }
}

function parsePoint(
  feature: Record<string, unknown>,
  known: Omit<DistancePoint, 'position'>[],
  problems: string[],
): DistancePoint | null {
  const geometry = feature.geometry as Record<string, unknown>;
  const c = geometry.coordinates as number[];
  const valid =
    Array.isArray(c) &&
    typeof c[0] === 'number' &&
    typeof c[1] === 'number' &&
    Math.abs(c[0]) <= 180 &&
    Math.abs(c[1]) <= 90;
  if (!valid) problems.push('point must be a [longitude, latitude] position');
  const p = isObject(feature.properties) ? feature.properties : {};
  if (!isObject(feature.properties)) problems.push('missing properties');
  const id = parseId(p, problems);
  const registration = known.find((k) => k.id === id);
  if (typeof id === 'string' && ID_PATTERN.test(id) && !registration) {
    problems.push(`no zone registers this point (registered: ${known.map((k) => k.id).join(', ') || 'none'})`);
  }
  checkKeys(p, ['id'], 'points', problems);
  if (problems.length > 0 || !registration) return null;
  return { ...registration, position: [c[0], c[1]] as LngLat };
}

function parseZone(feature: unknown, registered: readonly RegisteredZone[], problems: string[]): Zone | null {
  if (!isObject(feature) || feature.type !== 'Feature') {
    problems.push('not a GeoJSON Feature');
    return null;
  }
  const polygon = parsePolygon(feature.geometry, problems);
  const p = isObject(feature.properties) ? feature.properties : {};
  if (!isObject(feature.properties)) problems.push('missing properties');

  const id = parseId(p, problems);
  const registration = registered.find((z) => z.id === id);
  if (typeof id === 'string' && ID_PATTERN.test(id) && !registration) {
    problems.push(
      `no behavior is registered for this zone (registered: ${registered.map((z) => z.id).join(', ') || 'none'})`,
    );
  }
  checkKeys(p, ['id', 'softEdge'], 'zones', problems);

  const softEdge = p.softEdge ?? 0;
  if (typeof softEdge !== 'number' || !Number.isFinite(softEdge) || softEdge < 0) {
    problems.push(`softEdge must be a number of meters, 0 or more, got ${JSON.stringify(p.softEdge)}`);
  }

  if (problems.length > 0 || !polygon || !registration) return null;
  return { id, name: registration.name, softEdge: softEdge as number, ...polygon };
}

function parsePolygon(geometry: unknown, problems: string[]): Pick<Zone, 'ring' | 'holes'> | null {
  if (!isObject(geometry) || geometry.type !== 'Polygon' || !Array.isArray(geometry.coordinates)) {
    problems.push('geometry must be a Polygon (a zone) or a Point (a distance point)');
    return null;
  }
  if (geometry.coordinates.length === 0) {
    problems.push('polygon has no rings');
    return null;
  }
  const rings = geometry.coordinates.map((ring: unknown, i: number) =>
    parseRing(ring, i === 0 ? 'outline' : `hole ${i}`, problems),
  );
  if (rings.some((r) => r === null)) return null;
  const [outline, ...holes] = rings as Ring[];
  const ring = signedArea(outline) > 0 ? outline : [...outline].reverse();
  holes.forEach((hole, i) => {
    if (!hole.every((corner) => isInsidePolygon(corner, ring)))
      problems.push(`hole ${i + 1} must be inside the outline`);
  });
  if (problems.length > 0) return null;
  return { ring, holes: holes.map((hole) => (signedArea(hole) < 0 ? hole : [...hole].reverse())) };
}

function parseRing(ring: unknown, what: string, problems: string[]): Ring | null {
  const valid =
    Array.isArray(ring) &&
    ring.every(
      (pt) =>
        Array.isArray(pt) &&
        pt.length >= 2 &&
        typeof pt[0] === 'number' &&
        typeof pt[1] === 'number' &&
        Math.abs(pt[0]) <= 180 &&
        Math.abs(pt[1]) <= 90,
    );
  if (!valid) {
    problems.push(`${what} must be a list of [longitude, latitude] positions`);
    return null;
  }
  const positions = (ring as number[][]).map(([lng, lat]) => [lng, lat] as LngLat);
  const [first, last] = [positions[0], positions[positions.length - 1]];
  if (positions.length < 4 || first[0] !== last[0] || first[1] !== last[1]) {
    problems.push(`${what} must be closed (first position repeated at the end) with at least 3 corners`);
    return null;
  }
  if (signedArea(positions) === 0) {
    problems.push(`${what} has no area`);
    return null;
  }
  return positions;
}

function toGeoJSON(zones: Zone[], points: DistancePoint[]): ZoneDataGeoJSON {
  return {
    type: 'FeatureCollection',
    features: [
      ...zones.map(({ ring, holes, ...properties }): Feature<Polygon, ZoneProperties> => ({
        type: 'Feature',
        properties,
        geometry: { type: 'Polygon', coordinates: [ring, ...holes] },
      })),
      ...points.map(({ position, laps, ...rest }): Feature<Point, DistancePointProperties> => ({
        type: 'Feature',
        properties: laps ? { ...rest, laps } : rest,
        geometry: { type: 'Point', coordinates: position },
      })),
    ],
  };
}

// Inside the zone's outline and outside all its holes.
export function isInsideZone(point: LngLat, zone: Pick<Zone, 'ring' | 'holes'>): boolean {
  return isInsidePolygon(point, zone.ring) && !zone.holes.some((hole) => isInsidePolygon(point, hole));
}

// Meters from a point to the nearest of the zone's edges: its outline or a hole's.
function edgeDistanceMeters(point: LngLat, zone: Pick<Zone, 'ring' | 'holes'>): number {
  return Math.min(
    distanceToRingMeters(point, zone.ring),
    ...zone.holes.map((hole) => distanceToRingMeters(point, hole)),
  );
}

// A zone's level at a point, 0 to 1: 0 outside (or in a hole); inside, 1 for a hard edge, or for a soft edge a linear
// ramp from 0 at the nearest edge to 1 at softEdge meters in. (How the level maps to loudness is up to playback.)
export function zoneLevel(point: LngLat, zone: Zone): number {
  if (!isInsideZone(point, zone)) return 0;
  if (zone.softEdge <= 0) return 1;
  return Math.min(1, edgeDistanceMeters(point, zone) / zone.softEdge);
}

// Every zone playing at a point, in file order, with its level.
export function zoneLevels(point: LngLat, zones: Zone[]): { zone: Zone; level: number }[] {
  return zones.map((zone) => ({ zone, level: zoneLevel(point, zone) })).filter(({ level }) => level > 0);
}

// The walker's distance in meters to every distance point, in file order. All are always calculated, including points
// belonging to zones the walker isn't in; playback decides what to use.
// With the compass bearing to each (bearingDeg, degrees clockwise from north), for a zone that pans its points.
export function pointDistances(
  position: LngLat,
  points: DistancePoint[],
): { point: DistancePoint; meters: number; bearingDeg: number }[] {
  return points.map((point) => ({
    point,
    meters: distanceMeters(position, point.position),
    bearingDeg: bearingDeg(position, point.position),
  }));
}

// Meters from a point to a zone's nearest edge: positive inside, negative outside (or in a hole).
export function signedEdgeDistanceMeters(point: LngLat, zone: Zone): number {
  const meters = edgeDistanceMeters(point, zone);
  return isInsideZone(point, zone) ? meters : -meters;
}

// zoneLevels for a GPS position, which wanders a few meters even when the walker stands still. Standing on a hard edge
// would switch the zone on and off with every fix, so each edge gets a dead band hysteresisMeters wide on either side:
// a zone switches on once the position is that far inside it and off once it is that far outside, and in between it
// keeps its last state. `inside` holds the ids of the zones that were on at the previous position (empty at the start);
// pass the returned `inside` in with the next position. A zone that is on plays at its zoneLevel, except that a hard
// edge stays at 1 out to the far side of the band. hysteresisMeters 0 gives exactly zoneLevels.
export function trackZoneLevels(
  point: LngLat,
  zones: Zone[],
  inside: ReadonlySet<string>,
  hysteresisMeters: number,
): { levels: { zone: Zone; level: number }[]; inside: Set<string> } {
  const nowInside = new Set<string>();
  const levels: { zone: Zone; level: number }[] = [];
  for (const zone of zones) {
    const meters = signedEdgeDistanceMeters(point, zone);
    const on = inside.has(zone.id) ? meters > -hysteresisMeters : meters > hysteresisMeters;
    if (!on) continue;
    nowInside.add(zone.id);
    const level = zone.softEdge <= 0 ? 1 : Math.min(1, Math.max(0, meters / zone.softEdge));
    if (level > 0) levels.push({ zone, level });
  }
  return { levels, inside: nowInside };
}

// zone-data.json as the admin saves it: only what the file holds (names, points' zones and lap settings are in the
// registration), coordinates rounded to 6 decimals (about 0.1 m).
export function zoneDataFile(
  zones: (Pick<Zone, 'id' | 'softEdge' | 'ring'> & { holes?: Ring[] })[],
  points: Pick<DistancePoint, 'id' | 'position'>[],
): ZoneDataFile {
  const round = ([lng, lat]: LngLat): LngLat => [Math.round(lng * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6];
  return {
    type: 'FeatureCollection',
    features: [
      ...zones.map(({ id, softEdge, ring, holes = [] }): Feature<Polygon, ZoneFileProperties> => ({
        type: 'Feature',
        properties: { id, softEdge },
        geometry: { type: 'Polygon', coordinates: [ring, ...holes].map((r) => r.map(round)) },
      })),
      ...points.map(({ id, position }): Feature<Point, PointFileProperties> => ({
        type: 'Feature',
        properties: { id },
        geometry: { type: 'Point', coordinates: round(position) },
      })),
    ],
  };
}

export type ZoneFileProperties = Pick<Zone, 'id' | 'softEdge'>;
export type PointFileProperties = Pick<DistancePoint, 'id'>;
export type ZoneDataFile = FeatureCollection<Polygon | Point, ZoneFileProperties | PointFileProperties>;

// The file's text: one feature's properties per line and one polygon corner per line (the outline, then each hole), so
// a change in the admin shows up in git as a small diff.
export function formatZoneData(file: ZoneDataFile): string {
  const inline = (v: unknown): string =>
    Array.isArray(v)
      ? `[${v.map(inline).join(', ')}]`
      : v !== null && typeof v === 'object'
        ? `{${Object.entries(v)
            .map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`)
            .join(', ')}}`
        : JSON.stringify(v);
  const features = file.features.map((f) => {
    const geometry =
      f.geometry.type === 'Polygon'
        ? `{"type": "Polygon", "coordinates": [[\n${f.geometry.coordinates
            .map((ring) => ring.map((c) => `     ${inline(c)}`).join(',\n'))
            .join('\n   ], [\n')}\n   ]]}`
        : inline(f.geometry);
    return `  {\n   "type": "Feature",\n   "properties": ${inline(f.properties)},\n   "geometry": ${geometry}\n  }`;
  });
  return `{\n "type": "FeatureCollection",\n "features": [\n${features.join(',\n')}\n ]\n}\n`;
}
