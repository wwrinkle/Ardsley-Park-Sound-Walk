// The walk's area, hardcoded until walk-data/zone-data.json and its schema in @sound-walk/core exist
// (docs/ARCHITECTURE.md, section 5.3).
import type { FeatureCollection } from 'geojson';
import type { Bounds, Ring } from '@sound-walk/core';
import parkLabels from '../../../walk-data/park-labels.json';

// Smallest box around the whole walk.
export const WALK_BOUNDS: Bounds = [-75.154005, 40.124455, -75.146554, 40.128729];

// What walk-data/map.pmtiles covers (from its header): the walk plus about 300 m. The camera stays inside it.
export const TILE_BOUNDS: Bounds = [-75.157528, 40.12176, -75.1430309, 40.131424];

// One made-up zone in the middle of the walk, for testing the pin.
export const TEST_ZONE: Ring = [
  [-75.152, 40.1255],
  [-75.1488, 40.1255],
  [-75.1488, 40.1277],
  [-75.152, 40.1277],
  [-75.152, 40.1255],
];

const [w, s, e, n] = WALK_BOUNDS;

export const WALK_OVERLAY: FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { kind: 'bounds' },
      geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
    },
    { type: 'Feature', properties: { kind: 'zone' }, geometry: { type: 'Polygon', coordinates: [TEST_ZONE] } },
  ],
};

// The sport on each field, and the playgrounds (scripts/fetch-park-labels.mjs).
export const PARK_LABELS = parkLabels as FeatureCollection;
