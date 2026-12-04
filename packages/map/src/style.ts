import { layers, namedFlavor, type Flavor } from '@protomaps/basemaps';
import type {
  ExpressionSpecification,
  FilterSpecification,
  LayerSpecification,
  StyleSpecification,
} from '@maplibre/maplibre-gl-style-spec';
import type { Feature, FeatureCollection, MultiPolygon } from 'geojson';
import { insetPolygons, type LngLat, type Ring } from '@ardsley-park-sound-walk/core';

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

// Small channeled streams (OpenStreetMap waterway=drain, like Ardsley Creek) are drawn and labeled like streams.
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
    const icon = ['match', ['get', 'kind'], ...Object.entries(POI_ICONS_ADDED).flat(), l.layout?.['icon-image']];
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
// colors matching their outlines. First among the labels, so on a collision the basemap's labels (the park's name)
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
    // Move off the field's center rather than disappear when another label is in the way.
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
  // Normalized zone data (parseZoneData's geojson from @ardsley-park-sound-walk/core): zones with counter-clockwise rings and
  // softEdge filled in, and distance points.
  zones?: FeatureCollection;
  parkLabels?: FeatureCollection;
  // Without assets the map has no labels or icons.
  assets?: MapAssets | null;
};

const ZONE_COLOR = '#7c3aed';
const ZONE_OPACITY = 0.22;
// A soft-edged zone: a faint fill to its edge, plus nested insets that each add opacity, reaching ZONE_OPACITY where
// its level reaches full.
const SOFT_EDGE_STEPS = 6;
const SOFT_EDGE_BASE_OPACITY = 0.05;

// The soft edges drawn as geometry: each soft-edged zone shrunk by 1/6, 2/6 ... of its soft edge (insetPolygons from
// @ardsley-park-sound-walk/core: the outline moves in and the holes grow), so the shading follows the zone's shape, round its
// holes too, and never leaves it.
export function softEdgeFeatures(zones: FeatureCollection | undefined): FeatureCollection {
  const features: Feature<MultiPolygon>[] = [];
  for (const feature of zones?.features ?? []) {
    const softEdge = Number(feature.properties?.softEdge ?? 0);
    if (feature.geometry.type !== 'Polygon' || !(softEdge > 0)) continue;
    const rings = feature.geometry.coordinates as Ring[];
    for (let step = 1; step <= SOFT_EDGE_STEPS; step++) {
      const polygons = insetPolygons(rings, (softEdge * step) / SOFT_EDGE_STEPS);
      if (polygons.length === 0) break;
      features.push({
        type: 'Feature',
        properties: { zone: feature.properties?.id, step },
        geometry: { type: 'MultiPolygon', coordinates: polygons },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}

// Where the walker is, drawn in both views: GPS's accuracy as a circle around the dot (the dot itself is a marker,
// SoundMap). Empty while the pin is moved, which is exact.
export const POSITION_SOURCE = 'position';
// Dashed lines from the walker to each active distance point, in the rich view.
export const LINKS_SOURCE = 'point-links';

const POSITION_COLOR = '#2563eb';

export const POSITION_LAYERS: LayerSpecification[] = [
  {
    id: 'position-accuracy',
    type: 'fill',
    source: POSITION_SOURCE,
    paint: { 'fill-color': POSITION_COLOR, 'fill-opacity': 0.12 },
  },
  {
    id: 'position-accuracy-outline',
    type: 'line',
    source: POSITION_SOURCE,
    paint: { 'line-color': POSITION_COLOR, 'line-opacity': 0.4, 'line-width': 1 },
  },
];

// Distance points belonging to a zone take its color; global ones are dark gray. Lap points (properties.laps) are
// rings, with dotted, heavier lines, so they stand apart from plain distance points.
const IS_ZONE: ExpressionSpecification = ['==', ['geometry-type'], 'Polygon'];
const IS_POINT: ExpressionSpecification = ['==', ['geometry-type'], 'Point'];
const HAS_LAPS: ExpressionSpecification = ['has', 'laps'];
const POINT_COLOR: ExpressionSpecification = ['case', ['to-boolean', ['get', 'zone']], ZONE_COLOR, '#374151'];

// The rich view's layers (docs/ARCHITECTURE.md, section 5.1): the walk's box, the zones with their soft edges, the
// distance and lap points, and the lines to the active ones. The walk view leaves them out. In drawing order, below the
// labels.
export function richLayers(): LayerSpecification[] {
  const soft: ExpressionSpecification = ['>', ['coalesce', ['get', 'softEdge'], 0], 0];
  return [
    {
      id: 'overlay-outline',
      type: 'line',
      source: OVERLAY_SOURCE,
      paint: { 'line-color': '#ef4444', 'line-width': 2, 'line-dasharray': [2, 1] },
    },
    {
      id: 'zone-fill',
      type: 'fill',
      source: ZONES_SOURCE,
      filter: IS_ZONE,
      paint: {
        'fill-color': ZONE_COLOR,
        'fill-opacity': ['case', soft, SOFT_EDGE_BASE_OPACITY, ZONE_OPACITY],
      },
    },
    {
      id: 'zone-soft-edge',
      type: 'fill',
      source: ZONE_SOFT_EDGES_SOURCE,
      paint: {
        'fill-color': ZONE_COLOR,
        'fill-opacity': (ZONE_OPACITY - SOFT_EDGE_BASE_OPACITY) / SOFT_EDGE_STEPS,
      },
    },
    {
      id: 'zone-outline',
      type: 'line',
      source: ZONES_SOURCE,
      filter: IS_ZONE,
      paint: { 'line-color': ZONE_COLOR, 'line-width': 1.5 },
    },
    {
      id: 'point-link',
      type: 'line',
      source: LINKS_SOURCE,
      filter: ['!', HAS_LAPS],
      paint: { 'line-color': POINT_COLOR, 'line-width': 1.5, 'line-dasharray': [3, 2] },
    },
    {
      id: 'lap-point-link',
      type: 'line',
      source: LINKS_SOURCE,
      filter: HAS_LAPS,
      layout: { 'line-cap': 'round' },
      paint: { 'line-color': POINT_COLOR, 'line-width': 3, 'line-dasharray': [0.1, 2] },
    },
    {
      id: 'distance-point',
      type: 'circle',
      source: ZONES_SOURCE,
      filter: ['all', IS_POINT, ['!', HAS_LAPS]],
      paint: {
        'circle-radius': 5,
        'circle-color': POINT_COLOR,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
      },
    },
    {
      id: 'lap-point',
      type: 'circle',
      source: ZONES_SOURCE,
      filter: ['all', IS_POINT, HAS_LAPS],
      paint: {
        'circle-radius': 7,
        'circle-color': '#ffffff',
        'circle-stroke-color': POINT_COLOR,
        'circle-stroke-width': 3,
      },
    },
  ];
}

// The layer the position and rich layers go below, so labels stay on top; undefined without labels (no assets).
export function labelsBegin(assets: MapAssets | null | undefined): string | undefined {
  return assets ? PARK_LABELS.id : undefined;
}

const METERS_PER_DEGREE_LAT = 111_320;

// GPS's accuracy around the walker, as a polygon. Empty without a GPS position or accuracy.
export function accuracyFeatures(center: LngLat | null, meters: number | null): FeatureCollection {
  if (!center || meters === null || !(meters > 0)) return EMPTY;
  const [lng, lat] = center;
  const perLng = METERS_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180);
  const ring: LngLat[] = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * 2 * Math.PI;
    ring.push([lng + (meters * Math.cos(a)) / perLng, lat + (meters * Math.sin(a)) / METERS_PER_DEGREE_LAT]);
  }
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }],
  };
}

// A line from the walker to each active distance point in the zone data, carrying the point's zone and laps so the
// links are styled like their points. With `labels` (text by point id), a labeled point also gets a label feature:
// at the middle of its line for a distance point (only while it's active), just above the point for a lap point.
export function linkFeatures(
  from: LngLat | null,
  zones: FeatureCollection | undefined,
  activePoints: readonly string[],
  labels: Readonly<Record<string, string>> = {},
): FeatureCollection {
  const features: Feature[] = [];
  for (const feature of zones?.features ?? []) {
    if (feature.geometry.type !== 'Point') continue;
    const { id, zone, laps } = feature.properties ?? {};
    const at = feature.geometry.coordinates as LngLat;
    const active = from !== null && activePoints.includes(id);
    if (active) {
      features.push({
        type: 'Feature',
        properties: { id, zone, ...(laps ? { laps: true } : {}) },
        geometry: { type: 'LineString', coordinates: [from, at] },
      });
    }
    const label = labels[id];
    if (label === undefined) continue;
    if (laps) {
      features.push({
        type: 'Feature',
        properties: { id, zone, kind: 'laps', label },
        geometry: { type: 'Point', coordinates: at },
      });
    } else if (active) {
      const middle: LngLat = [(from[0] + at[0]) / 2, (from[1] + at[1]) / 2];
      features.push({
        type: 'Feature',
        properties: { id, zone, kind: 'distance', label },
        geometry: { type: 'Point', coordinates: middle },
      });
    }
  }
  return features.length > 0 ? { type: 'FeatureCollection', features } : EMPTY;
}

// The labels in the links source: a distance on the middle of its line, a lap count above its lap point. In the
// point's color, on top of everything (they need the bundled fonts, so only with MapAssets), and never hidden by a
// collision.
export const LINK_LABEL_LAYERS: LayerSpecification[] = [
  {
    id: 'point-label',
    type: 'symbol',
    source: LINKS_SOURCE,
    filter: ['all', IS_POINT, ['has', 'label']],
    layout: {
      'text-field': ['get', 'label'],
      'text-font': [FONTS.bold],
      'text-size': 13,
      'text-anchor': ['match', ['get', 'kind'], 'laps', 'bottom', 'center'],
      'text-offset': ['match', ['get', 'kind'], 'laps', ['literal', [0, -0.9]], ['literal', [0, 0]]],
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: { 'text-color': POINT_COLOR, 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
  },
];

// The Protomaps light basemap over the walk's bundled tiles, then English labels, POIs and road/place icons on top.
// The position and rich layers are added by SoundMap, below the labels (labelsBegin): they change while the map is
// open (the view, the walker's position), and on native changing the style reloads the whole map.
export function buildWalkStyle({ tilesUrl, overlay, zones, parkLabels, assets }: WalkStyleOptions): StyleSpecification {
  const labels = assets
    ? [PARK_LABELS, ...layers('protomaps', FLAVOR, { labelsOnly: true, lang: 'en' }).map(adjust)]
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
    layers: [...baseLayers(), ...labels],
  };
}
