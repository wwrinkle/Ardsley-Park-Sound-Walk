import { layers, namedFlavor, type Flavor } from '@protomaps/basemaps';
import type { StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import type { FeatureCollection } from 'geojson';

export const OVERLAY_SOURCE = 'walk';

// The fonts in ../glyphs, bundled so labels work offline. Named without spaces so the file paths MapLibre builds
// from {fontstack} need no escaping on native.
export const FONTS = { regular: 'NotoSans-Regular', bold: 'NotoSans-Medium', italic: 'NotoSans-Italic' };

const FLAVOR: Flavor = { ...namedFlavor('light'), ...FONTS };

// Where the bundled label fonts and icon sprites are served from (nativeAssets.ts, webAssets.ts).
export type MapAssets = {
  glyphs: string; // template with {fontstack} and {range}
  sprite: string; // base URL; MapLibre appends .json / .png (and @2x)
};

// The Protomaps light basemap over the walk's bundled tiles, the overlay above it, then English labels, POIs and
// road/place icons on top. Without assets the map has no labels or icons.
export function buildWalkStyle(tilesUrl: string, overlay: FeatureCollection, assets?: MapAssets | null): StyleSpecification {
  const labels = assets ? layers('protomaps', FLAVOR, { labelsOnly: true, lang: 'en' }) : [];
  return {
    version: 8,
    ...(assets ? { glyphs: assets.glyphs, sprite: assets.sprite } : {}),
    sources: {
      protomaps: {
        type: 'vector',
        url: tilesUrl,
        attribution: '© OpenStreetMap contributors, Protomaps',
      },
      [OVERLAY_SOURCE]: { type: 'geojson', data: overlay },
    },
    layers: [
      ...layers('protomaps', FLAVOR),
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
      ...labels,
    ],
  };
}
