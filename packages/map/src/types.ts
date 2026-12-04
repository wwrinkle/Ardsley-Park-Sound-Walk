import type { FeatureCollection } from 'geojson';
import type { Bounds, LngLat } from '@ardsley-park-sound-walk/core';

// The walk view shows only the map and the walker; the rich view adds the zones, points and lines to the active points
// (docs/ARCHITECTURE.md, section 5.1).
export type MapView = 'walk' | 'rich';

export type SoundMapProps = {
  // A pmtiles:// URL: pmtiles:// + a file:// path on native, pmtiles:// + an http(s) URL on web.
  tilesUrl: string;
  // Initial view.
  bounds: Bounds;
  // The camera can't leave this box (use the tile extract's bounds: outside it the map is blank).
  maxBounds?: Bounds;
  minZoom?: number;
  view: MapView;
  // Outlined over the basemap in the rich view (the walk's box).
  overlay: FeatureCollection;
  // The walk's zones and distance points, normalized by parseZoneData (@ardsley-park-sound-walk/core), drawn in the rich view: zones
  // filled, outlined and their soft edges shaded; points marked, lap points as rings.
  zones?: FeatureCollection;
  // Ids of the distance points to draw a line to from the walker, in the rich view.
  activePoints?: readonly string[];
  // Text to show by point id, in the rich view: an active distance point's on the middle of its line (its distance),
  // a lap point's just above it (its lap count). Formatted by the app, which picks the units.
  pointLabels?: Readonly<Record<string, string>>;
  // Points labeled with properties.label from zoom 16, colored by properties.kind ('pitch' or 'playground'):
  // walk-data/park-labels.json, the sport on each field and the playgrounds.
  parkLabels?: FeatureCollection;
  // The walker's dot; null hides it (no GPS fix yet).
  pin: LngLat | null;
  // The dot was dragged away from GPS: it's drawn hollow, without the accuracy circle.
  pinMoved: boolean;
  // GPS's accuracy radius in meters, drawn as a circle around the dot while it follows GPS.
  accuracyMeters?: number | null;
  // Called when the user drags the dot, or in the rich view taps the map.
  onPinChange: (pin: LngLat) => void;
};

export const PIN_COLOR = '#2563eb';
