// The walk's area, shared by the walker and the admin: its bounds, the map's park labels, the weather station, and
// parsing walk-data/zone-data.json against the registered zones (the behavior files). The walker bundles the zone data;
// the admin loads it from its dev server, so it can save it.
import type { FeatureCollection } from 'geojson';
import { parseZoneData, type Bounds, type ParsedZoneData } from '@ardsley-park-sound-walk/core';
import parkLabels from '../../../walk-data/park-labels.json';
import { BEHAVIORS } from './behaviors';

// Smallest box around the whole walk.
export const WALK_BOUNDS: Bounds = [-75.154005, 40.124455, -75.146554, 40.128729];

// What walk-data/map.pmtiles covers (from its header): the walk plus about 300 m. The camera stays inside it.
export const TILE_BOUNDS: Bounds = [-75.157528, 40.12176, -75.1430309, 40.131424];

const [w, s, e, n] = WALK_BOUNDS;

// The walk's box, outlined on the map.
export const WALK_OVERLAY: FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { kind: 'bounds' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [w, s],
            [e, s],
            [e, n],
            [w, n],
            [w, s],
          ],
        ],
      },
    },
  ],
};

// The National Weather Service station nearest Ardsley Park: Northeast Philadelphia Airport, about 13 km east.
// Found with https://api.weather.gov/points/40.1266,-75.1503/stations.
export const WEATHER_STATION = 'KPNE';

// The sport on each field, and the playgrounds (scripts/fetch-park-labels.mjs).
export const PARK_LABELS = parkLabels as FeatureCollection;

// zone-data.json's zones (the registered ones it places) and distance points. walkArea.test.ts keeps the file valid,
// so errors here mean an unchecked edit: the walk carries on without the bad features.
export function parseWalkData(json: unknown): ParsedZoneData {
  const parsed = parseZoneData(json, BEHAVIORS);
  for (const error of parsed.errors) console.warn('[walk] zone-data.json:', error);
  return parsed;
}
