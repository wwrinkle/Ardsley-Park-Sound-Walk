// The walk's area and data: its bounds, the zones and distance points (walk-data/zone-data.json, checked by
// parseZoneData from @sound-walk/core), and the map's park labels.
import type { FeatureCollection } from 'geojson';
import { parseZoneData, type Bounds } from '@sound-walk/core';
import parkLabels from '../../../walk-data/park-labels.json';
import zoneData from '../../../walk-data/zone-data.json';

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
      geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
    },
  ],
};

// packages/core's Jest test keeps zone-data.json valid, so errors here mean an unchecked edit: the walk carries on
// without the bad features.
const parsed = parseZoneData(zoneData);
for (const error of parsed.errors) console.warn('[walker] zone-data.json:', error);

export const ZONES = parsed.zones;
export const DISTANCE_POINTS = parsed.points;
export const ZONE_GEOJSON = parsed.geojson as FeatureCollection;

// The National Weather Service station nearest Ardsley Park: Northeast Philadelphia Airport, about 13 km east.
// Found with https://api.weather.gov/points/40.1266,-75.1503/stations.
export const WEATHER_STATION = 'KPNE';

// The sport on each field, and the playgrounds (scripts/fetch-park-labels.mjs).
export const PARK_LABELS = parkLabels as FeatureCollection;
