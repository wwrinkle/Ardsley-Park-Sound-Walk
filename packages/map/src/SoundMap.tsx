// Web SoundMap: maplibre-gl with the pmtiles protocol. Plain DOM, no react-native-web, so the Vite admin can use it as
// well as the walker's web build. Metro picks SoundMap.native.tsx on iOS and Android.
/// <reference path="./css.d.ts" />
import { useEffect, useRef, useState } from 'react';
import {
  addProtocol,
  setWorkerUrl,
  Map as MapLibreMap,
  Marker,
  type GeoJSONSource,
  type LngLat as MapLngLat,
  type MapOptions,
} from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  accuracyFeatures,
  buildWalkStyle,
  labelsBegin,
  LINK_LABEL_LAYERS,
  linkFeatures,
  LINKS_SOURCE,
  OVERLAY_SOURCE,
  PARK_LABELS_SOURCE,
  POSITION_LAYERS,
  POSITION_SOURCE,
  richLayers,
  softEdgeFeatures,
  ZONE_SOFT_EDGES_SOURCE,
  ZONES_SOURCE,
} from './style';
import { PIN_COLOR, type SoundMapProps } from './types';
import { mapAssets } from './webAssets';

// maplibre-gl carries a newer copy of the style-spec types than maplibre-react-native pins (26.4.4), which style.ts
// is typed against. They differ only in "font-faces", which the walk's style doesn't use.
type WebStyle = Exclude<MapOptions['style'], string | undefined>;

// Where the web app serves maplibre-gl's worker: scripts/copy-web-assets.js copies it into the app's public/ folder.
// Relative to the page, so the app works from a subfolder too (the walker on GitHub Pages).
const WORKER_PATH = 'maplibre/maplibre-gl-worker.mjs';

let maplibreSetUp = false;
function setUpMaplibre() {
  if (maplibreSetUp) return;
  setWorkerUrl(new URL(WORKER_PATH, document.baseURI).href);
  addProtocol('pmtiles', new Protocol().tile);
  maplibreSetUp = true;
}

const RICH_LAYERS = richLayers();

// Web only, for the admin, which edits zones on top of the map.
export type WebSoundMapProps = SoundMapProps & {
  // Called with the map once its style has loaded and SoundMap's layers are in, and with null when it goes.
  onMap?: (map: MapLibreMap | null) => void;
  // false: a click on the map leaves the dot where it is (while the admin draws a zone or places a point).
  // Dragging the dot still moves it. Default true.
  tapMovesPin?: boolean;
};

// The dot: solid while it follows GPS, hollow once dragged away.
function stylePin(el: HTMLElement, moved: boolean) {
  Object.assign(
    el.style,
    moved
      ? { backgroundColor: '#ffffff', border: `5px solid ${PIN_COLOR}` }
      : { backgroundColor: PIN_COLOR, border: '3px solid #ffffff' },
  );
}

export function SoundMap({
  tilesUrl,
  bounds,
  maxBounds,
  minZoom,
  view,
  overlay,
  zones,
  activePoints = [],
  pointLabels,
  parkLabels,
  pin,
  pinMoved,
  accuracyMeters = null,
  onPinChange,
  onMap,
  tapMovesPin = true,
}: WebSoundMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const marker = useRef<Marker | null>(null);
  // Set once the style has loaded and the position and rich layers are added: the effects below wait for it.
  const [ready, setReady] = useState(false);
  // The map's event handlers are bound once, so they read the latest props through refs.
  const latest = useRef({ onPinChange, overlay, zones, parkLabels, view, tapMovesPin });
  useEffect(() => {
    latest.current = { onPinChange, overlay, zones, parkLabels, view, tapMovesPin };
  });

  // One map per tile source. The view options only apply when it's created, as on native.
  useEffect(() => {
    setUpMaplibre();
    const assets = mapAssets();
    const m = new MapLibreMap({
      container: container.current!,
      style: buildWalkStyle({
        tilesUrl,
        overlay: latest.current.overlay,
        zones: latest.current.zones,
        parkLabels: latest.current.parkLabels,
        assets,
      }) as WebStyle,
      bounds,
      maxBounds,
      minZoom,
      attributionControl: { compact: true },
    });
    m.once('load', () => {
      m.addSource(POSITION_SOURCE, { type: 'geojson', data: accuracyFeatures(null, null) });
      m.addSource(LINKS_SOURCE, { type: 'geojson', data: linkFeatures(null, undefined, []) });
      const before = labelsBegin(assets);
      for (const layer of [...POSITION_LAYERS, ...RICH_LAYERS])
        m.addLayer(layer as Parameters<MapLibreMap['addLayer']>[0], before);
      // The point labels go on top of everything (they need the fonts, which web always has).
      for (const layer of LINK_LABEL_LAYERS) m.addLayer(layer as Parameters<MapLibreMap['addLayer']>[0]);
      setReady(true);
    });
    const el = document.createElement('div');
    Object.assign(el.style, {
      width: '22px',
      height: '22px',
      borderRadius: '50%',
      boxSizing: 'border-box',
      cursor: 'grab',
    });
    const mk = new Marker({ element: el, draggable: true }).setLngLat([bounds[0], bounds[1]]).addTo(m);
    const emit = (lngLat: MapLngLat) => latest.current.onPinChange([lngLat.lng, lngLat.lat]);
    mk.on('drag', () => emit(mk.getLngLat()));
    // Tapping moves the dot in the rich view only: on a walk, a tap is more likely a pan gone wrong.
    // Clicks on a marker (the dot, the admin's editing handles) bubble up to the map: only the map itself counts.
    m.on('click', (e) => {
      const { view: v, tapMovesPin: tap } = latest.current;
      if (v === 'rich' && tap && e.originalEvent.target === m.getCanvas()) emit(e.lngLat);
    });
    map.current = m;
    marker.current = mk;
    return () => {
      m.remove();
      map.current = null;
      marker.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial view only; see above
  }, [tilesUrl]);

  useEffect(() => {
    if (!ready || !map.current) return;
    onMap?.(map.current);
    return () => onMap?.(null);
  }, [ready, onMap]);

  useEffect(() => {
    const mk = marker.current;
    if (!mk) return;
    if (pin) mk.setLngLat(pin);
    const el = mk.getElement();
    el.style.display = pin ? '' : 'none';
    stylePin(el, pinMoved);
  }, [pin, pinMoved, tilesUrl]);

  useEffect(() => {
    if (!ready) return;
    for (const layer of [...RICH_LAYERS, ...LINK_LABEL_LAYERS]) {
      map.current?.setLayoutProperty(layer.id, 'visibility', view === 'rich' ? 'visible' : 'none');
    }
  }, [view, ready]);

  useEffect(() => {
    if (!ready) return;
    map.current
      ?.getSource<GeoJSONSource>(POSITION_SOURCE)
      ?.setData(accuracyFeatures(pinMoved ? null : pin, accuracyMeters));
  }, [pin, pinMoved, accuracyMeters, ready]);

  const activeKey = activePoints.join(',');
  const labelsKey = JSON.stringify(pointLabels ?? {});
  useEffect(() => {
    if (!ready) return;
    map.current?.getSource<GeoJSONSource>(LINKS_SOURCE)?.setData(linkFeatures(pin, zones, activePoints, pointLabels));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- activeKey and labelsKey stand for activePoints and pointLabels
  }, [pin, zones, activeKey, labelsKey, ready]);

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
