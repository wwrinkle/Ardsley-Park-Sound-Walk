// The walk's zones and distance points, from walk-data/zone-data.json: a GeoJSON FeatureCollection.
//
// A Polygon feature is a zone:
//   properties.id        stable id, lowercase words joined by hyphens ("ardsley-park"); never reuse or rename
//   properties.name      shown to people
//   properties.behaviour a name from the behaviour registry (behaviours.ts)
//   properties.params    that behaviour's parameters; missing ones take the registry's defaults
//   properties.softEdge  metres (default 0). 0 is a hard edge: full level inside, silent outside. Above 0, the level
//                        ramps from 0 at the edge to full that far inside it.
// Zones may overlap: every zone containing the walker plays at its own level (zoneLevels).
//
// A Point feature is a distance point: the walker's distance to it, in metres, is always calculated (pointDistances)
// for patterns to use.
//   properties.id, properties.name   as for zones (ids are shared: no point may reuse a zone's id)
//   properties.zone      a zone id: the point belongs to that zone's pattern. Leave it out for a global point,
//                        available to every pattern.
import type { Feature, FeatureCollection, Point, Polygon } from 'geojson';
import { BEHAVIOURS, type BehaviourDefinition, type ParamValue } from './behaviours';
import { distanceMetres, distanceToRingMetres, isInsidePolygon, signedArea, type LngLat, type Ring } from './geo';

export type Zone = {
  id: string;
  name: string;
  behaviour: string;
  params: Record<string, ParamValue>;
  softEdge: number;
  // Closed and counter-clockwise, whatever order the file had.
  ring: Ring;
};

export type DistancePoint = {
  id: string;
  name: string;
  // The zone whose pattern it belongs to, or null for a global point.
  zone: string | null;
  position: LngLat;
};

export type ZoneProperties = Omit<Zone, 'ring'>;
export type DistancePointProperties = Omit<DistancePoint, 'position'>;

export type ZoneDataGeoJSON = FeatureCollection<Polygon | Point, ZoneProperties | DistancePointProperties>;

export type ParsedZoneData = {
  zones: Zone[];
  points: DistancePoint[];
  // The valid zones and points as GeoJSON again, normalized (defaults filled in, rings counter-clockwise), for the map.
  geojson: ZoneDataGeoJSON;
  // One line per problem. Features with errors are left out of zones, points and geojson.
  errors: string[];
};

const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function parseZoneData(
  json: unknown,
  behaviours: Record<string, BehaviourDefinition> = BEHAVIOURS
): ParsedZoneData {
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
    const parsed = isPoint ? parsePoint(feature, problems) : parseZone(feature, behaviours, problems);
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

function parseIdAndName(p: Record<string, unknown>, problems: string[]) {
  const { id, name } = p;
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    problems.push(`id must be lowercase words joined by hyphens, got ${JSON.stringify(id)}`);
  }
  if (typeof name !== 'string' || name.trim() === '') problems.push('name must be a non-empty string');
  return { id: id as string, name: name as string };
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
  const { id, name } = parseIdAndName(p, problems);
  const zone = p.zone ?? null;
  if (zone !== null && typeof zone !== 'string') problems.push(`zone must be a zone id, got ${JSON.stringify(zone)}`);
  for (const key of Object.keys(p)) {
    if (!['id', 'name', 'zone'].includes(key)) problems.push(`unknown property "${key}" (points take id, name, zone)`);
  }
  if (problems.length > 0) return null;
  return { id, name, zone: zone as string | null, position: [c[0], c[1]] as LngLat };
}

function parseZone(feature: unknown, behaviours: Record<string, BehaviourDefinition>, problems: string[]): Zone | null {
  if (!isObject(feature) || feature.type !== 'Feature') {
    problems.push('not a GeoJSON Feature');
    return null;
  }
  const ring = parseRing(feature.geometry, problems);
  const p = isObject(feature.properties) ? feature.properties : {};
  if (!isObject(feature.properties)) problems.push('missing properties');

  const { id, name } = parseIdAndName(p, problems);

  const softEdge = p.softEdge ?? 0;
  if (typeof softEdge !== 'number' || !Number.isFinite(softEdge) || softEdge < 0) {
    problems.push(`softEdge must be a number of metres, 0 or more, got ${JSON.stringify(p.softEdge)}`);
  }

  const behaviourName = p.behaviour;
  const behaviour = typeof behaviourName === 'string' ? behaviours[behaviourName] : undefined;
  let params: Record<string, ParamValue> = {};
  if (!behaviour) {
    problems.push(
      `unknown behaviour ${JSON.stringify(behaviourName)} (known: ${Object.keys(behaviours).join(', ')})`
    );
  } else {
    params = parseParams(p.params ?? {}, behaviour, problems);
  }

  if (problems.length > 0 || !ring) return null;
  return {
    id,
    name,
    behaviour: behaviourName as string,
    params,
    softEdge: softEdge as number,
    ring,
  };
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

function parseParams(raw: unknown, behaviour: BehaviourDefinition, problems: string[]): Record<string, ParamValue> {
  if (!isObject(raw)) {
    problems.push('params must be an object');
    return {};
  }
  for (const key of Object.keys(raw)) {
    if (!(key in behaviour.params)) {
      problems.push(`unknown param "${key}" (known: ${Object.keys(behaviour.params).join(', ') || 'none'})`);
    }
  }
  const params: Record<string, ParamValue> = {};
  for (const [key, spec] of Object.entries(behaviour.params)) {
    const value = raw[key] ?? spec.default;
    const bad = (expected: string) => problems.push(`param "${key}" must be ${expected}, got ${JSON.stringify(value)}`);
    if (spec.type === 'number') {
      if (typeof value !== 'number' || value < spec.min || value > spec.max) bad(`a number from ${spec.min} to ${spec.max}`);
    } else if (spec.type === 'choice') {
      if (typeof value !== 'string' || !spec.options.includes(value)) bad(`one of ${spec.options.join(', ')}`);
    } else if (typeof value !== 'boolean') {
      bad('true or false');
    }
    params[key] = value as ParamValue;
  }
  return params;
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
        ({ position, ...properties }): Feature<Point, DistancePointProperties> => ({
          type: 'Feature',
          properties,
          geometry: { type: 'Point', coordinates: position },
        })
      ),
    ],
  };
}

// A zone's level at a point, 0 to 1: 0 outside; inside, 1 for a hard edge, or for a soft edge a linear ramp from 0 at
// the edge to 1 at softEdge metres in. (How the level maps to loudness is up to playback.)
export function zoneLevel(point: LngLat, zone: Zone): number {
  if (!isInsidePolygon(point, zone.ring)) return 0;
  if (zone.softEdge <= 0) return 1;
  return Math.min(1, distanceToRingMetres(point, zone.ring) / zone.softEdge);
}

// Every zone playing at a point, in file order, with its level.
export function zoneLevels(point: LngLat, zones: Zone[]): { zone: Zone; level: number }[] {
  return zones.map((zone) => ({ zone, level: zoneLevel(point, zone) })).filter(({ level }) => level > 0);
}

// The walker's distance in metres to every distance point, in file order. All are always calculated, including points
// belonging to zones the walker isn't in; playback decides what to use.
export function pointDistances(position: LngLat, points: DistancePoint[]): { point: DistancePoint; metres: number }[] {
  return points.map((point) => ({ point, metres: distanceMetres(position, point.position) }));
}
