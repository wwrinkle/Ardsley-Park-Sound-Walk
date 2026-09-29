import type { FeatureCollection } from 'geojson';
import type { Bounds, LngLat } from '@sound-walk/core';

export type SoundMapProps = {
  // A pmtiles:// URL: pmtiles:// + a file:// path on native, pmtiles:// + an http(s) URL on web.
  tilesUrl: string;
  // Initial view.
  bounds: Bounds;
  // The camera can't leave this box (use the tile extract's bounds: outside it the map is blank).
  maxBounds?: Bounds;
  minZoom?: number;
  // Outlined over the basemap (the walk's box).
  overlay: FeatureCollection;
  // The walk's zones and distance points, normalized by parseZoneData (@sound-walk/core): zones filled, outlined and
  // their soft edges shaded; points marked and named.
  zones?: FeatureCollection;
  // Points labelled with properties.label from zoom 16, coloured by properties.kind ('pitch' or 'playground'):
  // walk-data/park-labels.json, the sport on each field and the playgrounds.
  parkLabels?: FeatureCollection;
  pin: LngLat;
  pinColor?: string;
  // Called when the user taps the map or drags the pin.
  onPinChange: (pin: LngLat) => void;
};

export const DEFAULT_PIN_COLOR = '#ef4444';
