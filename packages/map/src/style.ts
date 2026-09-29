import { layers, namedFlavor, type Flavor } from '@protomaps/basemaps';
import type { FilterSpecification, LayerSpecification, StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import type { FeatureCollection } from 'geojson';

export const OVERLAY_SOURCE = 'walk';

// The fonts in ../glyphs, bundled so labels work offline. Named without spaces so the file paths MapLibre builds
// from {fontstack} need no escaping on native.
export const FONTS = { regular: 'NotoSans-Regular', bold: 'NotoSans-Medium', italic: 'NotoSans-Italic' };

const FLAVOR: Flavor = { ...namedFlavor('light'), ...FONTS };

// Sports fields and playgrounds, so they stand out inside parks. The tiles have both (landuse kinds "pitch" and
// "playground", from OpenStreetMap). The Protomaps style doesn't draw pitches, and fills playgrounds in the same green
// as parks. The pitch shapes don't say which sport.
function fillWithOutline(kind: string, fill: string, outline: string): LayerSpecification[] {
  const filter: FilterSpecification = ['==', ['get', 'kind'], kind];
  const common = { source: 'protomaps', 'source-layer': 'landuse', filter };
  return [
    { id: `landuse_${kind}`, type: 'fill', ...common, paint: { 'fill-color': fill } },
    {
      id: `landuse_${kind}_outline`,
      type: 'line',
      ...common,
      paint: { 'line-color': outline, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.5, 18, 1.5] },
    },
  ];
}

const PARK_DETAIL_LAYERS: LayerSpecification[] = [
  ...fillWithOutline('pitch', '#bfe3c0', '#8cc49f'),
  ...fillWithOutline('playground', '#f1e2b8', '#d4b76e'),
];

// The Protomaps base layers with the sports fields and playgrounds just above its parks and green spaces, below
// water and roads.
function baseLayers(): LayerSpecification[] {
  const base = layers('protomaps', FLAVOR);
  const at = base.findIndex((layer) => layer.id === 'landuse_urban_green') + 1;
  return at > 0 ? [...base.slice(0, at), ...PARK_DETAIL_LAYERS, ...base.slice(at)] : [...base, ...PARK_DETAIL_LAYERS];
}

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
      ...baseLayers(),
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
