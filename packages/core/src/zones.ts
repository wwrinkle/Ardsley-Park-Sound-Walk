// The walk's zones and distance points, from walk-data/zone-data.json: a GeoJSON FeatureCollection. The admin writes it
// (formatZoneData).
//
// The zones themselves are code: each is a behavior file in packages/walk/src/behaviors/, registered with its id and
// name. The file only places them. A Polygon feature is a registered zone's area:
//   properties.id        the registered zone's id (lowercase words joined by hyphens, "ardsley-park")
//   properties.softEdge  meters (default 0). 0 is a hard edge: full level inside, silent outside. Above 0, the level
//                        ramps from 0 at the edge to full that far inside it.
// A registered zone without a polygon isn't on the map yet, and doesn't play. Zones may overlap: every zone containing
// the walker plays at its own level (zoneLevels).
//
// A Point feature is a distance point: the walker's distance to it, in meters, is always calculated (pointDistances)
// for patterns to use.
//   properties.id        stable id, lowercase words joined by hyphens; no point may reuse a zone's id
//   properties.name      shown to people
//   properties.zone      a zone id: the point belongs to that zone, and its behavior gets its distance and laps.
//                        Leave it out for a global point, available to every pattern.
//   properties.laps      optional: count the walker's laps around the point (settings in laps.ts).
import type { Feature, FeatureCollection, Point, Polygon } from 'geojson';
import { distanceMeters, distanceToRingMeters, isInsidePolygon, signedArea, type LngLat, type Ring } from './geo';
import { parseLapSettings, type LapSettings } from './laps';

// A zone registered in code (a behavior file): parseZoneData places these.
export type RegisteredZone = { id: string; name: string };

export type Zone = {
  id: string;
  // From the registration, not the file.
  name: string;
  softEdge: number;
  // Closed and counter-clockwise, whatever order the file had.
  ring: Ring;
};

export type DistancePoint = {
  id: string;
  name: string;
  // The zone whose pattern it belongs to, or null for a global point.
  zone: string | null;
  // Lap counting around the point (trackLaps), or null for none.
  laps: LapSettings | null;
  position: LngLat;
};

export type ZoneProperties = Omit<Zone, 'ring'>;
// `laps` is left out for a point that doesn't count laps.
export type DistancePointProperties = Omit<DistancePoint, 'position' | 'laps'> & { laps?: LapSettings };

export type ZoneDataGeoJSON = FeatureCollection<Polygon | Point, ZoneProperties | DistancePointProperties>;

export type ParsedZoneData = {
  zones: Zone[];
  points: DistancePoint[];
  // The valid zones and points as GeoJSON again, normalized (defaults filled in, rings counter-clockwise), for the map.
  geojson: ZoneDataGeoJSON;
  // One line per problem. Features with errors are left out of zones, points and geojson.
  errors: string[];
};

export const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function parseZoneData(json: unknown, registered: readonly RegisteredZone[]): ParsedZoneData {
  const errors: string[] = [];
  const zones: Zone[] = [];
  const points: DistancePoint[] = [];
  if (!isObject(json) || json.type !== 'FeatureCollection' || !Array.isArray(json.features)) {
    return { zones, points, geojson: toGeoJSON(zones, points), errors: ['not a GeoJSON FeatureCollection'] };
  }
  const seen = new Set<string>();
  const pointsAt = new Map<DistancePoint, string>();
  json.features.forEach((feature: unknown, i: number) => {
    const isPoint = isObject(feature) && isObject(feature.geometry) && feature.geometry.type === 'Point';
    const id = isObject(feature) && isObject(feature.properties) ? feature.properties.id : undefined;
    const where = typeof id === 'string' ? `${isPoint ? 'point' : 'zone'} "${id}" (features[${i}])` : `features[${i}]`;
    const problems: string[] = [];
    const parsed = isPoint ? parsePoint(feature, problems) : parseZone(feature, registered, problems);
    if (parsed && seen.has(parsed.id)) problems.push(`duplicate id "${parsed.id}"`);
    if (parsed) seen.add(parsed.id);
    if (problems.length > 0 || !parsed) {
      errors.push(...problems.map((p) => `${where}: ${p}`));
    } else if ('ring' in parsed) {
      zones.push(parsed);
    } else {
      points.push(parsed);
      pointsAt.set(parsed, where);
    }
  });
  // A point can only belong to a zone that exists (and is valid).
  const zoneIds = new Set(zones.map((z) => z.id));
  const validPoints = points.filter((point) => {
    if (point.zone === null || zoneIds.has(point.zone)) return true;
    errors.push(`${pointsAt.get(point)}: zone "${point.zone}" is not a zone in this file`);
    return false;
  });
  return { zones, points: validPoints, geojson: toGeoJSON(zones, validPoints), errors };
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

function parsePoint(feature: Record<string, unknown>, problems: string[]): DistancePoint | null {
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
  const { name } = p;
  if (typeof name !== 'string' || name.trim() === '') problems.push('name must be a non-empty string');
  const zone = p.zone ?? null;
  if (zone !== null && typeof zone !== 'string') problems.push(`zone must be a zone id, got ${JSON.stringify(zone)}`);
  checkKeys(p, ['id', 'name', 'zone', 'laps'], 'points', problems);
  const laps = p.laps === undefined ? null : parseLapSettings(p.laps, zone as string | null, problems);
  if (problems.length > 0) return null;
  return { id, name: name as string, zone: zone as string | null, laps, position: [c[0], c[1]] as LngLat };
}

function parseZone(feature: unknown, registered: readonly RegisteredZone[], problems: string[]): Zone | null {
  if (!isObject(feature) || feature.type !== 'Feature') {
    problems.push('not a GeoJSON Feature');
    return null;
  }
  const ring = parseRing(feature.geometry, problems);
  const p = isObject(feature.properties) ? feature.properties : {};
  if (!isObject(feature.properties)) problems.push('missing properties');

  const id = parseId(p, problems);
  const registration = registered.find((z) => z.id === id);
  if (typeof id === 'string' && ID_PATTERN.test(id) && !registration) {
    problems.push(
      `no behavior is registered for this zone (registered: ${registered.map((z) => z.id).join(', ') || 'none'})`
    );
  }
  checkKeys(p, ['id', 'softEdge'], 'zones', problems);

  const softEdge = p.softEdge ?? 0;
  if (typeof softEdge !== 'number' || !Number.isFinite(softEdge) || softEdge < 0) {
    problems.push(`softEdge must be a number of meters, 0 or more, got ${JSON.stringify(p.softEdge)}`);
  }

  if (problems.length > 0 || !ring || !registration) return null;
  return { id, name: registration.name, softEdge: softEdge as number, ring };
}

function parseRing(geometry: unknown, problems: string[]): Ring | null {
  if (!isObject(geometry) || geometry.type !== 'Polygon' || !Array.isArray(geometry.coordinates)) {
    problems.push('geometry must be a Polygon (a zone) or a Point (a distance point)');
    return null;
  }
  if (geometry.coordinates.length !== 1) {
    problems.push('polygons with holes are not supported (exactly one ring)');
    return null;
  }
  const ring = geometry.coordinates[0] as unknown;
  const valid =
    Array.isArray(ring) &&
    ring.every(
      (pt) =>
        Array.isArray(pt) &&
        pt.length >= 2 &&
        typeof pt[0] === 'number' &&
        typeof pt[1] === 'number' &&
        Math.abs(pt[0]) <= 180 &&
        Math.abs(pt[1]) <= 90
    );
  if (!valid) {
    problems.push('ring must be a list of [longitude, latitude] positions');
    return null;
  }
  const positions = (ring as number[][]).map(([lng, lat]) => [lng, lat] as LngLat);
  const [first, last] = [positions[0], positions[positions.length - 1]];
  if (positions.length < 4 || first[0] !== last[0] || first[1] !== last[1]) {
    problems.push('ring must be closed (first position repeated at the end) with at least 3 corners');
    return null;
  }
  const area = signedArea(positions);
  if (area === 0) {
    problems.push('ring has no area');
    return null;
  }
  return area > 0 ? positions : positions.reverse();
}

function toGeoJSON(zones: Zone[], points: DistancePoint[]): ZoneDataGeoJSON {
  return {
    type: 'FeatureCollection',
    features: [
      ...zones.map(
        ({ ring, ...properties }): Feature<Polygon, ZoneProperties> => ({
          type: 'Feature',
          properties,
          geometry: { type: 'Polygon', coordinates: [ring] },
        })
      ),
      ...points.map(
        ({ position, laps, ...rest }): Feature<Point, DistancePointProperties> => ({
          type: 'Feature',
          properties: laps ? { ...rest, laps } : rest,
          geometry: { type: 'Point', coordinates: position },
        })
      ),
    ],
  };
}

// A zone's level at a point, 0 to 1: 0 outside; inside, 1 for a hard edge, or for a soft edge a linear ramp from 0 at
// the edge to 1 at softEdge meters in. (How the level maps to loudness is up to playback.)
export function zoneLevel(point: LngLat, zone: Zone): number {
  if (!isInsidePolygon(point, zone.ring)) return 0;
  if (zone.softEdge <= 0) return 1;
  return Math.min(1, distanceToRingMeters(point, zone.ring) / zone.softEdge);
}

// Every zone playing at a point, in file order, with its level.
export function zoneLevels(point: LngLat, zones: Zone[]): { zone: Zone; level: number }[] {
  return zones.map((zone) => ({ zone, level: zoneLevel(point, zone) })).filter(({ level }) => level > 0);
}

// The walker's distance in meters to every distance point, in file order. All are always calculated, including points
// belonging to zones the walker isn't in; playback decides what to use.
export function pointDistances(position: LngLat, points: DistancePoint[]): { point: DistancePoint; meters: number }[] {
  return points.map((point) => ({ point, meters: distanceMeters(position, point.position) }));
}

// Meters from a point to a zone's edge: positive inside, negative outside.
export function signedEdgeDistanceMeters(point: LngLat, zone: Zone): number {
  const meters = distanceToRingMeters(point, zone.ring);
  return isInsidePolygon(point, zone.ring) ? meters : -meters;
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
  hysteresisMeters: number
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

// zone-data.json as the admin saves it: only what the file holds (a zone's name is in its registration), coordinates
// rounded to 6 decimals (about 0.1 m).
export function zoneDataFile(zones: Pick<Zone, 'id' | 'softEdge' | 'ring'>[], points: DistancePoint[]): ZoneDataFile {
  const round = ([lng, lat]: LngLat): LngLat => [Math.round(lng * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6];
  return {
    type: 'FeatureCollection',
    features: [
      ...zones.map(
        ({ id, softEdge, ring }): Feature<Polygon, ZoneFileProperties> => ({
          type: 'Feature',
          properties: { id, softEdge },
          geometry: { type: 'Polygon', coordinates: [ring.map(round)] },
        })
      ),
      ...points.map(
        ({ id, name, zone, laps, position }): Feature<Point, DistancePointProperties> => ({
          type: 'Feature',
          properties: { id, name, ...(zone !== null ? { zone } : {}), ...(laps ? { laps } : {}) } as DistancePointProperties,
          geometry: { type: 'Point', coordinates: round(position) },
        })
      ),
    ],
  };
}

export type ZoneFileProperties = Pick<Zone, 'id' | 'softEdge'>;
export type ZoneDataFile = FeatureCollection<Polygon | Point, ZoneFileProperties | DistancePointProperties>;

// The file's text: one feature's properties per line and one polygon corner per line, so a change in the admin shows
// up in git as a small diff.
export function formatZoneData(file: ZoneDataFile): string {
  const inline = (v: unknown): string =>
    Array.isArray(v)
      ? `[${v.map(inline).join(', ')}]`
      : v !== null && typeof v === 'object'
        ? `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(', ')}}`
        : JSON.stringify(v);
  const features = file.features.map((f) => {
    const geometry =
      f.geometry.type === 'Polygon'
        ? `{"type": "Polygon", "coordinates": [[\n${f.geometry.coordinates[0].map((c) => `     ${inline(c)}`).join(',\n')}\n   ]]}`
        : inline(f.geometry);
    return `  {\n   "type": "Feature",\n   "properties": ${inline(f.properties)},\n   "geometry": ${geometry}\n  }`;
  });
  return `{\n "type": "FeatureCollection",\n "features": [\n${features.join(',\n')}\n ]\n}\n`;
}
