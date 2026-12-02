export type LngLat = [lng: number, lat: number];

// West, south, east, north: the same order as MapLibre's bounds on both platforms.
export type Bounds = [west: number, south: number, east: number, north: number];

// A closed polygon ring (first point repeated at the end), as in GeoJSON.
export type Ring = LngLat[];

// Ray casting. Fine for the walk's zones: small, simple polygons far from the poles and the antimeridian.
export function isInsidePolygon([x, y]: LngLat, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function boundsCenter([west, south, east, north]: Bounds): LngLat {
  return [(west + east) / 2, (south + north) / 2];
}

// Meters per degree, for the short distances inside one walk. An equirectangular projection around the point is
// accurate to well under a meter across a few kilometers.
const METERS_PER_DEGREE_LAT = 110_574;
const METERS_PER_DEGREE_LNG_AT_EQUATOR = 111_320;

// Shortest distance in meters from a point to a ring's edge (inside or outside).
export function distanceToRingMeters([lng, lat]: LngLat, ring: Ring): number {
  const kx = METERS_PER_DEGREE_LNG_AT_EQUATOR * Math.cos((lat * Math.PI) / 180);
  const ky = METERS_PER_DEGREE_LAT;
  let best = Infinity;
  for (let i = 0; i < ring.length - 1; i++) {
    const ax = (ring[i][0] - lng) * kx;
    const ay = (ring[i][1] - lat) * ky;
    const bx = (ring[i + 1][0] - lng) * kx;
    const by = (ring[i + 1][1] - lat) * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSq = dx * dx + dy * dy;
    // Closest point on segment a-b to the origin (the point).
    const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSq));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

// Positive for a counter-clockwise ring (GeoJSON's order for outer rings), negative for clockwise.
export function signedArea(ring: Ring): number {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return area / 2;
}

// Meters east and north from one point in the walk to another (same projection as distanceToRingMeters).
export function offsetMeters([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): [east: number, north: number] {
  const kx = METERS_PER_DEGREE_LNG_AT_EQUATOR * Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
  return [(lng2 - lng1) * kx, (lat2 - lat1) * METERS_PER_DEGREE_LAT];
}

// Distance in meters between two points in the walk.
export function distanceMeters(from: LngLat, to: LngLat): number {
  return Math.hypot(...offsetMeters(from, to));
}

// The compass bearing from one point in the walk to another: degrees clockwise from north, 0 to 360 (0 when they're
// the same point).
export function bearingDeg(from: LngLat, to: LngLat): number {
  const [east, north] = offsetMeters(from, to);
  return ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
}
