// Zone editing on the map, for the selected zone (or the global points): handles on top of SoundMap's layers.
// - Corners: drag to move, right-click to delete (a zone keeps at least 3).
// - Midpoints, between corners: click, or drag, to add a corner there.
// - Points: drag to move.
// - Drawing (mode 'draw'): each click on the map adds a corner; click the first corner or press Enter to finish,
//   Backspace takes the last one back, Escape cancels.
// - Placing a point (mode 'place'): the next click on the map is where it goes; Escape cancels.
// Drags preview every move and undo as one step (checkpoint when a drag starts).
import { useEffect, useRef, useState } from 'react';
import { Marker, type GeoJSONSource, type Map as MapLibreMap, type MapMouseEvent } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import type { LngLat } from '@sound-walk/core';
import type { Draft, DraftPoint, ZoneDraft } from './useZoneDraft';

// A zone by id, or with zone null the global points.
export type Selection = { zone: string | null } | null;

export type EditMode = { kind: 'idle' } | { kind: 'draw' } | { kind: 'place'; laps: boolean };

const SOURCE = 'admin-edit';
const EDIT_COLOR = '#ea580c';
// Screen distance between two corners below which the midpoint handle between them is hidden.
const MIN_MIDPOINT_GAP_PX = 28;
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

type Options = {
  map: MapLibreMap | null;
  draft: Draft | null;
  selection: Selection;
  mode: EditMode;
  zoneDraft: Pick<ZoneDraft, 'edit' | 'preview' | 'checkpoint'>;
  // A drawing finished (at least 3 corners), or null when it was cancelled.
  onDrawn: (corners: LngLat[] | null) => void;
  // Where the point being placed goes, or null when placing was cancelled.
  onPlaced: (position: LngLat | null) => void;
};

const toLngLat = (m: Marker): LngLat => {
  const { lng, lat } = m.getLngLat();
  return [lng, lat];
};

function handle(style: Partial<CSSStyleDeclaration>, title: string): HTMLElement {
  const el = document.createElement('div');
  Object.assign(el.style, { boxSizing: 'border-box', cursor: 'pointer', ...style });
  el.title = title;
  return el;
}

const setCorners = (draft: Draft, zone: string, change: (corners: LngLat[]) => LngLat[]): Draft => ({
  ...draft,
  zones: draft.zones.map((z) => (z.id === zone && z.corners ? { ...z, corners: change(z.corners) } : z)),
});

const midpoint = (a: LngLat, b: LngLat): LngLat => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

export function useZoneEditing({ map, draft, selection, mode, zoneDraft, onDrawn, onPlaced }: Options) {
  // The drawing in progress.
  const [drawing, setDrawing] = useState<LngLat[]>([]);
  const [cursor, setCursor] = useState<LngLat | null>(null);
  const latest = useRef({ draft, selection, zoneDraft, drawing, onDrawn, onPlaced });
  useEffect(() => {
    latest.current = { draft, selection, zoneDraft, drawing, onDrawn, onPlaced };
  });

  const zone = selection?.zone ? draft?.zones.find((z) => z.id === selection.zone) : undefined;
  const corners = mode.kind === 'draw' ? null : (zone?.corners ?? null);
  const points: DraftPoint[] = selection && draft ? draft.points.filter((p) => p.zone === selection.zone) : [];

  // The layers: the selected zone's outline, and the drawing with a line on to the cursor.
  useEffect(() => {
    if (!map) return;
    map.addSource(SOURCE, { type: 'geojson', data: EMPTY });
    map.addLayer({
      id: 'admin-draw-fill',
      type: 'fill',
      source: SOURCE,
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: { 'fill-color': EDIT_COLOR, 'fill-opacity': 0.12 },
    });
    map.addLayer({
      id: 'admin-outline',
      type: 'line',
      source: SOURCE,
      filter: ['==', ['get', 'kind'], 'outline'],
      paint: { 'line-color': EDIT_COLOR, 'line-width': 2.5 },
    });
    map.addLayer({
      id: 'admin-drawing',
      type: 'line',
      source: SOURCE,
      filter: ['==', ['get', 'kind'], 'drawing'],
      paint: { 'line-color': EDIT_COLOR, 'line-width': 2, 'line-dasharray': [2, 1.5] },
    });
    return () => {
      // The map may already be gone (SoundMap unmounting).
      if (!map.getStyle()) return;
      for (const id of ['admin-draw-fill', 'admin-outline', 'admin-drawing']) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SOURCE)) map.removeSource(SOURCE);
    };
  }, [map]);

  useEffect(() => {
    const features: FeatureCollection['features'] = [];
    if (corners && corners.length >= 2) {
      features.push({
        type: 'Feature',
        properties: { kind: 'outline' },
        geometry: { type: 'LineString', coordinates: [...corners, corners[0]] },
      });
    }
    if (mode.kind === 'draw' && drawing.length > 0) {
      const line = cursor ? [...drawing, cursor] : drawing;
      features.push({ type: 'Feature', properties: { kind: 'drawing' }, geometry: { type: 'LineString', coordinates: line } });
      if (line.length >= 3) {
        features.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...line, line[0]]] } });
      }
    }
    map?.getSource<GeoJSONSource>(SOURCE)?.setData({ type: 'FeatureCollection', features });
  }, [map, corners, mode.kind, drawing, cursor]);

  // Corner and midpoint handles. Rebuilt when the corners are added or removed; a drag only moves them (below), so
  // the handle being dragged stays put under the mouse.
  const cornerMarkers = useRef<Marker[]>([]);
  const midMarkers = useRef<Marker[]>([]);
  const cornerCount = corners?.length ?? 0;
  const zoneId = zone?.id ?? null;
  useEffect(() => {
    if (!map || !zoneId || cornerCount === 0) return;
    const current = () => latest.current.draft?.zones.find((z) => z.id === zoneId)?.corners ?? [];
    const cornerHandles = Array.from({ length: cornerCount }, (_, i) => {
      const el = handle(
        { width: '12px', height: '12px', background: '#fff', border: `2px solid ${EDIT_COLOR}`, cursor: 'move' },
        'Drag to move. Right-click to delete.'
      );
      const m = new Marker({ element: el, draggable: true }).setLngLat(current()[i]).addTo(map);
      m.on('dragstart', () => latest.current.zoneDraft.checkpoint());
      m.on('drag', () =>
        latest.current.zoneDraft.preview((d) => setCorners(d, zoneId, (c) => c.map((p, j) => (j === i ? toLngLat(m) : p))))
      );
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (current().length > 3) latest.current.zoneDraft.edit((d) => setCorners(d, zoneId, (c) => c.filter((_, j) => j !== i)));
      });
      return m;
    });
    const midHandles = Array.from({ length: cornerCount }, (_, i) => {
      const el = handle(
        { width: '10px', height: '10px', borderRadius: '50%', background: EDIT_COLOR, opacity: '0.55', border: '1px solid #fff' },
        'Click or drag to add a corner'
      );
      const c = current();
      const m = new Marker({ element: el, draggable: true }).setLngLat(midpoint(c[i], c[(i + 1) % c.length])).addTo(map);
      const insert = (at: LngLat) =>
        latest.current.zoneDraft.edit((d) => setCorners(d, zoneId, (cs) => [...cs.slice(0, i + 1), at, ...cs.slice(i + 1)]));
      // A drag ends with a click on the handle too: that one mustn't add a second corner.
      let dragged = false;
      m.on('dragstart', () => (dragged = true));
      m.on('dragend', () => insert(toLngLat(m)));
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (dragged) dragged = false;
        else insert(toLngLat(m));
      });
      return m;
    });
    cornerMarkers.current = cornerHandles;
    midMarkers.current = midHandles;
    return () => {
      for (const m of [...cornerHandles, ...midHandles]) m.remove();
      cornerMarkers.current = [];
      midMarkers.current = [];
    };
  }, [map, zoneId, cornerCount]);

  useEffect(() => {
    if (!map || !corners) return;
    cornerMarkers.current.forEach((m, i) => corners[i] && m.setLngLat(corners[i]));
    midMarkers.current.forEach((m, i) => corners[i] && m.setLngLat(midpoint(corners[i], corners[(i + 1) % corners.length])));
    // A midpoint between corners close together on screen would sit on top of them: hidden until zoomed in.
    const spaceMidpoints = () =>
      midMarkers.current.forEach((m, i) => {
        const [a, b] = [corners[i], corners[(i + 1) % corners.length]];
        if (!a || !b) return;
        const gap = map.project(a).dist(map.project(b));
        m.getElement().style.visibility = gap < MIN_MIDPOINT_GAP_PX ? 'hidden' : '';
      });
    spaceMidpoints();
    map.on('zoom', spaceMidpoints);
    return () => {
      map.off('zoom', spaceMidpoints);
    };
  }, [map, corners, cornerCount]);

  // Point handles, the same way: rebuilt when points come or go, moved otherwise.
  const pointMarkers = useRef(new Map<string, Marker>());
  const pointKeys = points.map((p) => `${p.key}:${p.laps ? 'lap' : 'distance'}`).join(',');
  useEffect(() => {
    if (!map || !pointKeys) return;
    const markers = new Map<string, Marker>();
    for (const entry of pointKeys.split(',')) {
      const [key, kind] = entry.split(':');
      const point = latest.current.draft?.points.find((p) => p.key === key);
      if (!point) continue;
      const el = handle(
        {
          width: '22px',
          height: '22px',
          borderRadius: '50%',
          border: `3px ${kind === 'lap' ? 'dotted' : 'solid'} ${EDIT_COLOR}`,
          background: 'rgba(255,255,255,0.35)',
          cursor: 'move',
        },
        `${point.name}: drag to move`
      );
      el.addEventListener('click', (e) => e.stopPropagation());
      const m = new Marker({ element: el, draggable: true }).setLngLat(point.position).addTo(map);
      m.on('dragstart', () => latest.current.zoneDraft.checkpoint());
      m.on('drag', () =>
        latest.current.zoneDraft.preview((d) => ({
          ...d,
          points: d.points.map((p) => (p.key === key ? { ...p, position: toLngLat(m) } : p)),
        }))
      );
      markers.set(key, m);
    }
    pointMarkers.current = markers;
    return () => {
      for (const m of markers.values()) m.remove();
      pointMarkers.current = new Map();
    };
  }, [map, pointKeys]);

  useEffect(() => {
    for (const p of points) {
      pointMarkers.current.get(p.key)?.setLngLat(p.position);
      const el = pointMarkers.current.get(p.key)?.getElement();
      if (el) el.title = `${p.name}: drag to move`;
    }
  }, [points]);

  // Drawing and placing: clicks on the map, the cursor line and the keys.
  const finishDrawing = useRef<() => void>(() => {});
  const drawingKind = mode.kind;
  useEffect(() => {
    if (!map || drawingKind === 'idle') return;
    setDrawing([]);
    setCursor(null);
    const canvas = map.getCanvas();
    canvas.style.cursor = 'crosshair';
    map.doubleClickZoom.disable();
    const finish = () => {
      const { drawing: d, onDrawn: done } = latest.current;
      if (d.length >= 3) done(d);
    };
    const click = (e: MapMouseEvent) => {
      if (e.originalEvent.target !== canvas) return;
      const at: LngLat = [e.lngLat.lng, e.lngLat.lat];
      if (drawingKind === 'place') latest.current.onPlaced(at);
      else setDrawing((d) => [...d, at]);
    };
    const move = (e: MapMouseEvent) => setCursor([e.lngLat.lng, e.lngLat.lat]);
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'Escape') {
        if (drawingKind === 'place') latest.current.onPlaced(null);
        else latest.current.onDrawn(null);
      } else if (drawingKind === 'draw' && e.key === 'Enter') {
        finish();
      } else if (drawingKind === 'draw' && e.key === 'Backspace') {
        e.preventDefault();
        setDrawing((d) => d.slice(0, -1));
      }
    };
    map.on('click', click);
    if (drawingKind === 'draw') map.on('mousemove', move);
    window.addEventListener('keydown', key);
    finishDrawing.current = finish;
    return () => {
      canvas.style.cursor = '';
      map.doubleClickZoom.enable();
      map.off('click', click);
      map.off('mousemove', move);
      window.removeEventListener('keydown', key);
      finishDrawing.current = () => {};
    };
  }, [map, drawingKind]);

  // The drawing's corners: the first one finishes it.
  useEffect(() => {
    if (!map || mode.kind !== 'draw' || drawing.length === 0) return;
    const markers = drawing.map((at, i) => {
      const first = i === 0 && drawing.length >= 3;
      const el = handle(
        {
          width: first ? '16px' : '10px',
          height: first ? '16px' : '10px',
          background: first ? EDIT_COLOR : '#fff',
          border: `2px solid ${EDIT_COLOR}`,
          borderRadius: '50%',
        },
        first ? 'Click to finish' : ''
      );
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (first) finishDrawing.current();
      });
      return new Marker({ element: el }).setLngLat(at).addTo(map);
    });
    return () => markers.forEach((m) => m.remove());
  }, [map, mode.kind, drawing]);

  return { drawingCorners: drawing.length, finishDrawing: () => finishDrawing.current() };
}
