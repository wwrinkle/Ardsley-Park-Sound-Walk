import { layers, namedFlavor, type Flavor } from '@protomaps/basemaps';
import type {
  ExpressionSpecification,
  FilterSpecification,
  LayerSpecification,
  StyleSpecification,
} from '@maplibre/maplibre-gl-style-spec';
import type { Feature, FeatureCollection, MultiPolygon } from 'geojson';
import { insetRings, type Ring } from '@sound-walk/core';

export const OVERLAY_SOURCE = 'walk';
export const ZONES_SOURCE = 'zones';
export const ZONE_SOFT_EDGES_SOURCE = 'zone-soft-edges';
export const PARK_LABELS_SOURCE = 'park-labels';

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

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
  // Nature reserves get the same green as parks, so a dashed edge shows where one ends and the other begins.
  {
    id: 'landuse_nature_reserve_outline',
    type: 'line',
    source: 'protomaps',
    'source-layer': 'landuse',
    filter: ['==', ['get', 'kind'], 'nature_reserve'],
    paint: { 'line-color': '#4f8f6a', 'line-width': 1.2, 'line-dasharray': [3, 2] },
  },
];

// Small channelled streams (OpenStreetMap waterway=drain, like Ardsley Creek) are drawn and labelled like streams.
// Protomaps only draws rivers and streams.
const STREAM_KINDS_ADDED = ['drain'];

// POI icons from the walk sprite (scripts/build-walk-sprite.mjs): kinds the Protomaps pois layer leaves out
// (information), and replacements for its icons (toilets: a restroom sign instead of a toilet roll).
const POI_ICONS_ADDED: Record<string, string> = { information: 'walk:information', toilets: 'walk:toilets' };

// Adjusts Protomaps layers in place: extra stream kinds, extra POI kinds and icons.
function adjust(layer: LayerSpecification): LayerSpecification {
  const l = layer as LayerSpecification & { filter?: unknown[]; layout?: Record<string, unknown> };
  if (l.id === 'water_stream' || l.id === 'water_waterway_label') {
    // Legacy filter: ["in", "kind", "river", "stream"]
    return { ...l, filter: [...(l.filter as unknown[]), ...STREAM_KINDS_ADDED] } as LayerSpecification;
  }
  if (l.id === 'pois') {
    // ["all", ["in", ["get", "kind"], ["literal", [...kinds]]], ...]; icon-image: ["match", ["get", "kind"], ...]
    const filter = structuredClone(l.filter) as unknown[];
    const kinds = ((filter[1] as unknown[])[2] as unknown[])[1] as string[];
    kinds.push(...Object.keys(POI_ICONS_ADDED).filter((kind) => !kinds.includes(kind)));
    const icon = [
      'match',
      ['get', 'kind'],
      ...Object.entries(POI_ICONS_ADDED).flat(),
      l.layout?.['icon-image'],
    ];
    return { ...l, filter, layout: { ...l.layout, 'icon-image': icon } } as LayerSpecification;
  }
  return layer;
}

// The Protomaps base layers with the sports fields and playgrounds just above its parks and green spaces, below
// water and roads.
function baseLayers(): LayerSpecification[] {
  const base = layers('protomaps', FLAVOR).map(adjust);
  const at = base.findIndex((layer) => layer.id === 'landuse_urban_green') + 1;
  return at > 0 ? [...base.slice(0, at), ...PARK_DETAIL_LAYERS, ...base.slice(at)] : [...base, ...PARK_DETAIL_LAYERS];
}

// The sport on each field and the playgrounds, which Protomaps' tiles don't label (walk-data/park-labels.json), in
// colours matching their outlines. First among the labels, so on a collision the basemap's labels (the park's name)
// win.
const PARK_LABELS: LayerSpecification = {
  id: 'park-labels',
  type: 'symbol',
  source: PARK_LABELS_SOURCE,
  minzoom: 16,
  layout: {
    'text-field': ['get', 'label'],
    'text-font': [FONTS.italic],
    'text-size': ['interpolate', ['linear'], ['zoom'], 16, 10, 19, 14],
    'text-max-width': 6,
    // Move off the field's centre rather than disappear when another label is in the way.
    'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right'],
    'text-radial-offset': 0.6,
  },
  paint: {
    'text-color': ['match', ['get', 'kind'], 'playground', '#8a6a1f', '#3f7d59'],
    'text-halo-color': '#ffffff',
    'text-halo-width': 1.2,
  },
};

// Where the bundled label fonts and icon sprites are served from (nativeAssets.ts, webAssets.ts).
export type MapAssets = {
  glyphs: string; // template with {fontstack} and {range}
  sprites: string; // folder holding light* (Protomaps) and walk* (ours); MapLibre appends .json / .png (and @2x)
};

export type WalkStyleOptions = {
  tilesUrl: string;
  overlay: FeatureCollection;
  // Normalized zone data (parseZoneData's geojson from @sound-walk/core): zones with counter-clockwise rings and
  // softEdge filled in, and distance points.
  zones?: FeatureCollection;
  parkLabels?: FeatureCollection;
  // Without assets the map has no labels or icons.
  assets?: MapAssets | null;
};

const ZONE_COLOUR = '#7c3aed';
const ZONE_OPACITY = 0.22;
// A soft-edged zone: a faint fill to its edge, plus nested insets that each add opacity, reaching ZONE_OPACITY where
// its level reaches full.
const SOFT_EDGE_STEPS = 6;
const SOFT_EDGE_BASE_OPACITY = 0.05;

// The soft edges drawn as geometry: each soft-edged zone shrunk by 1/6, 2/6 ... of its soft edge (insetRings from
// @sound-walk/core), so the shading follows the zone's shape and never leaves it.
export function softEdgeFeatures(zones: FeatureCollection | undefined): FeatureCollection {
  const features: Feature<MultiPolygon>[] = [];
  for (const feature of zones?.features ?? []) {
    const softEdge = Number(feature.properties?.softEdge ?? 0);
    if (feature.geometry.type !== 'Polygon' || !(softEdge > 0)) continue;
    const ring = feature.geometry.coordinates[0] as Ring;
    for (let step = 1; step <= SOFT_EDGE_STEPS; step++) {
      const rings = insetRings(ring, (softEdge * step) / SOFT_EDGE_STEPS);
      if (rings.length === 0) break;
      features.push({
        type: 'Feature',
        properties: { zone: feature.properties?.id, step },
        geometry: { type: 'MultiPolygon', coordinates: rings.map((r) => [r]) },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}

function zoneLayers(): LayerSpecification[] {
  const soft: ExpressionSpecification = ['>', ['coalesce', ['get', 'softEdge'], 0], 0];
  return [
    {
      id: 'zone-fill',
      type: 'fill',
      source: ZONES_SOURCE,
      filter: IS_ZONE,
      paint: {
        'fill-color': ZONE_COLOUR,
        'fill-opacity': ['case', soft, SOFT_EDGE_BASE_OPACITY, ZONE_OPACITY],
      },
    },
    {
      id: 'zone-soft-edge',
      type: 'fill',
      source: ZONE_SOFT_EDGES_SOURCE,
      paint: {
        'fill-color': ZONE_COLOUR,
        'fill-opacity': (ZONE_OPACITY - SOFT_EDGE_BASE_OPACITY) / SOFT_EDGE_STEPS,
      },
    },
    {
      id: 'zone-outline',
      type: 'line',
      source: ZONES_SOURCE,
      filter: IS_ZONE,
      paint: { 'line-color': ZONE_COLOUR, 'line-width': 1.5 },
    },
    {
      id: 'distance-point',
      type: 'circle',
      source: ZONES_SOURCE,
      filter: IS_POINT,
      paint: {
        'circle-radius': 5,
        'circle-color': POINT_COLOUR,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
      },
    },
  ];
}

// Distance points belonging to a zone take its colour; global ones are dark grey.
const IS_ZONE: ExpressionSpecification = ['==', ['geometry-type'], 'Polygon'];
const IS_POINT: ExpressionSpecification = ['==', ['geometry-type'], 'Point'];
const POINT_COLOUR: ExpressionSpecification = ['case', ['to-boolean', ['get', 'zone']], ZONE_COLOUR, '#374151'];

// Distance point names, with the labels (they need the fonts).
const DISTANCE_POINT_LABELS: LayerSpecification = {
  id: 'distance-point-labels',
  type: 'symbol',
  source: ZONES_SOURCE,
  filter: IS_POINT,
  layout: {
    'text-field': ['get', 'name'],
    'text-font': [FONTS.bold],
    'text-size': 11,
    'text-anchor': 'top',
    'text-offset': [0, 0.7],
  },
  paint: { 'text-color': POINT_COLOUR, 'text-halo-color': '#ffffff', 'text-halo-width': 1.2 },
};

// The Protomaps light basemap over the walk's bundled tiles, then the zones and the overlay, then English labels,
// POIs and road/place icons on top.
export function buildWalkStyle({
  tilesUrl,
  overlay,
  zones,
  parkLabels,
  assets,
}: WalkStyleOptions): StyleSpecification {
  const labels = assets
    ? [
        PARK_LABELS,
        ...layers('protomaps', FLAVOR, { labelsOnly: true, lang: 'en' }).map(adjust),
        DISTANCE_POINT_LABELS,
      ]
    : [];
  return {
    version: 8,
    ...(assets
      ? {
          glyphs: assets.glyphs,
          sprite: [
            { id: 'default', url: `${assets.sprites}/light` },
            { id: 'walk', url: `${assets.sprites}/walk` },
          ],
        }
      : {}),
    sources: {
      protomaps: {
        type: 'vector',
        url: tilesUrl,
        attribution: '© OpenStreetMap contributors, Protomaps',
      },
      [ZONES_SOURCE]: { type: 'geojson', data: zones ?? EMPTY },
      [ZONE_SOFT_EDGES_SOURCE]: { type: 'geojson', data: softEdgeFeatures(zones) },
      [OVERLAY_SOURCE]: { type: 'geojson', data: overlay },
      [PARK_LABELS_SOURCE]: { type: 'geojson', data: parkLabels ?? EMPTY },
    },
    layers: [
      ...baseLayers(),
      ...zoneLayers(),
      {
        id: 'overlay-outline',
        type: 'line',
        source: OVERLAY_SOURCE,
        paint: { 'line-color': '#ef4444', 'line-width': 2, 'line-dasharray': [2, 1] },
      },
      ...labels,
    ],
  };
}
