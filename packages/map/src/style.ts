import { layers, namedFlavor } from '@protomaps/basemaps';
import type { StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import type { FeatureCollection } from 'geojson';

export const OVERLAY_SOURCE = 'walk';

// The Protomaps light basemap over the walk's bundled tiles, plus the overlay. Label (symbol) layers are left out:
// they need glyph fonts, which would be a network fetch. Bundling glyphs for offline labels is still to do.
export function buildWalkStyle(tilesUrl: string, overlay: FeatureCollection): StyleSpecification {
  return {
    version: 8,
    sources: {
      protomaps: {
        type: 'vector',
        url: tilesUrl,
        attribution: '© OpenStreetMap contributors, Protomaps',
      },
      [OVERLAY_SOURCE]: { type: 'geojson', data: overlay },
    },
    layers: [
      ...layers('protomaps', namedFlavor('light')).filter((layer) => layer.type !== 'symbol'),
      {
        id: 'zone-fill',
        type: 'fill',
        source: OVERLAY_SOURCE,
        filter: ['==', ['get', 'kind'], 'zone'],
        paint: { 'fill-color': '#7c3aed', 'fill-opacity': 0.25 },
      },
      {
        id: 'overlay-outline',
        type: 'line',
        source: OVERLAY_SOURCE,
        paint: {
          'line-color': ['match', ['get', 'kind'], 'zone', '#7c3aed', '#ef4444'],
          'line-width': 2,
          'line-dasharray': [2, 1],
        },
      },
    ],
  };
}
