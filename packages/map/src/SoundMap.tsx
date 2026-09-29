// Web SoundMap: maplibre-gl with the pmtiles protocol. Plain DOM, no react-native-web, so the Vite admin can use it as
// well as the walker's web build. Metro picks SoundMap.native.tsx on iOS and Android.
/// <reference path="./css.d.ts" />
import { useEffect, useRef } from 'react';
import { addProtocol, setWorkerUrl, Map as MapLibreMap, Marker, type GeoJSONSource, type LngLat as MapLngLat, type MapOptions } from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  buildWalkStyle,
  OVERLAY_SOURCE,
  PARK_LABELS_SOURCE,
  softEdgeFeatures,
  ZONE_SOFT_EDGES_SOURCE,
  ZONES_SOURCE,
} from './style';
import { DEFAULT_PIN_COLOR, type SoundMapProps } from './types';
import { mapAssets } from './webAssets';

// maplibre-gl carries a newer copy of the style-spec types than maplibre-react-native pins (26.2.1), which style.ts
// is typed against. They differ only in "font-faces", which the walk's style doesn't use.
type WebStyle = Exclude<MapOptions['style'], string | undefined>;

// Where the web app serves maplibre-gl's worker: scripts/copy-web-assets.js copies it into the app's public/ folder.
const WORKER_PATH = '/maplibre/maplibre-gl-worker.mjs';

let maplibreSetUp = false;
function setUpMaplibre() {
  if (maplibreSetUp) return;
  setWorkerUrl(new URL(WORKER_PATH, window.location.href).href);
  addProtocol('pmtiles', new Protocol().tile);
  maplibreSetUp = true;
}

export function SoundMap({
  tilesUrl,
  bounds,
  maxBounds,
  minZoom,
  overlay,
  zones,
  parkLabels,
  pin,
  pinColor,
  onPinChange,
}: SoundMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const marker = useRef<Marker | null>(null);
  // The map's event handlers are bound once, so they read the latest props through refs.
  const latest = useRef({ onPinChange, overlay, zones, parkLabels, pin });
  useEffect(() => {
    latest.current = { onPinChange, overlay, zones, parkLabels, pin };
  });

  // One map per tile source. The view options only apply when it's created, as on native.
  useEffect(() => {
    setUpMaplibre();
    const m = new MapLibreMap({
      container: container.current!,
      style: buildWalkStyle({
        tilesUrl,
        overlay: latest.current.overlay,
        zones: latest.current.zones,
        parkLabels: latest.current.parkLabels,
        assets: mapAssets(),
      }) as WebStyle,
      bounds,
      maxBounds,
      minZoom,
      attributionControl: { compact: true },
    });
    const el = document.createElement('div');
    Object.assign(el.style, {
      width: '22px',
      height: '22px',
      borderRadius: '50%',
      border: '3px solid #fff',
      boxSizing: 'border-box',
      cursor: 'grab',
    });
    const mk = new Marker({ element: el, draggable: true }).setLngLat(latest.current.pin).addTo(m);
    const emit = (lngLat: MapLngLat) => latest.current.onPinChange([lngLat.lng, lngLat.lat]);
    mk.on('drag', () => emit(mk.getLngLat()));
    m.on('click', (e) => emit(e.lngLat));
    map.current = m;
    marker.current = mk;
    return () => {
      m.remove();
      map.current = null;
      marker.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial view only; see above
  }, [tilesUrl]);

  useEffect(() => {
    marker.current?.setLngLat(pin);
  }, [pin]);

  useEffect(() => {
    const el = marker.current?.getElement();
    if (el) el.style.backgroundColor = pinColor ?? DEFAULT_PIN_COLOR;
  }, [pinColor, tilesUrl]);

  useEffect(() => {
    map.current?.getSource<GeoJSONSource>(OVERLAY_SOURCE)?.setData(overlay);
  }, [overlay]);

  useEffect(() => {
    if (!zones) return;
    map.current?.getSource<GeoJSONSource>(ZONES_SOURCE)?.setData(zones);
    map.current?.getSource<GeoJSONSource>(ZONE_SOFT_EDGES_SOURCE)?.setData(softEdgeFeatures(zones));
  }, [zones]);

  useEffect(() => {
    if (parkLabels) map.current?.getSource<GeoJSONSource>(PARK_LABELS_SOURCE)?.setData(parkLabels);
  }, [parkLabels]);

  return (
    <div style={{ position: 'relative', flex: 1, width: '100%', height: '100%', minHeight: 0 }}>
      <div ref={container} style={{ position: 'absolute', inset: 0 }} />
    </div>
  );
}
