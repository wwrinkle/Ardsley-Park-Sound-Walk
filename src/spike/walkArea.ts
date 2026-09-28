// MAP SPIKE (throwaway): geometry and map style shared by the native and web spike screens.
// See docs/ARCHITECTURE.md section 5.4. Hardcoded here; the real app reads walk-data/walk.json.

import { layers, namedFlavor } from '@protomaps/basemaps';
import type { StyleSpecification } from '@maplibre/maplibre-gl-style-spec';

export type LngLat = [lng: number, lat: number];

// Smallest box around the whole walk (walk-data/map.pmtiles covers this plus ~300 m).
export const WALK_BOUNDS: [west: number, south: number, east: number, north: number] = [
  -75.154005, 40.124455, -75.146554, 40.128729,
];

export const WALK_CENTER: LngLat = [(WALK_BOUNDS[0] + WALK_BOUNDS[2]) / 2, (WALK_BOUNDS[1] + WALK_BOUNDS[3]) / 2];

// One made-up test zone in the middle of the walk area.
export const TEST_ZONE: LngLat[] = [
  [-75.152, 40.1255],
  [-75.1488, 40.1255],
  [-75.1488, 40.1277],
  [-75.152, 40.1277],
  [-75.152, 40.1255],
];

export const REMOTE_DEMO_STYLE = 'https://demotiles.maplibre.org/style.json';

// Ray casting; fine for small simple polygons like the test zone.
export function isInsidePolygon([x, y]: LngLat, ring: LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Protomaps light basemap over the walk's own tiles, plus the walk box and test zone. Label (symbol) layers are left
// out: they need glyph fonts, which would be a network fetch, and this spike only tests the tiles offline.
export function buildWalkStyle(pmtilesUrl: string): StyleSpecification {
  return {
    version: 8,
    sources: {
      protomaps: {
        type: 'vector',
        url: pmtilesUrl,
        attribution: '© OpenStreetMap contributors, Protomaps',
      },
      walk: {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { kind: 'bounds' },
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [WALK_BOUNDS[0], WALK_BOUNDS[1]],
                    [WALK_BOUNDS[2], WALK_BOUNDS[1]],
                    [WALK_BOUNDS[2], WALK_BOUNDS[3]],
                    [WALK_BOUNDS[0], WALK_BOUNDS[3]],
                    [WALK_BOUNDS[0], WALK_BOUNDS[1]],
                  ],
                ],
              },
            },
            {
              type: 'Feature',
              properties: { kind: 'zone' },
              geometry: { type: 'Polygon', coordinates: [TEST_ZONE] },
            },
          ],
        },
      },
    },
    layers: [
      ...layers('protomaps', namedFlavor('light')).filter((layer) => layer.type !== 'symbol'),
      {
        id: 'zone-fill',
        type: 'fill',
        source: 'walk',
        filter: ['==', ['get', 'kind'], 'zone'],
        paint: { 'fill-color': '#7c3aed', 'fill-opacity': 0.25 },
      },
      {
        id: 'walk-outline',
        type: 'line',
        source: 'walk',
        paint: {
          'line-color': ['match', ['get', 'kind'], 'zone', '#7c3aed', '#ef4444'],
          'line-width': 2,
          'line-dasharray': [2, 1],
        },
      },
    ],
  };
}
