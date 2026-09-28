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
