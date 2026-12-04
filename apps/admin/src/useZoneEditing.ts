// Zone editing on the map, for the selected zone: handles on top of SoundMap's layers, for its outline and each hole.
// - Corners: drag to move, right-click to delete (a ring keeps at least 3).
// - Midpoints, between corners: click, or drag, to add a corner there.
// - The zone's placed points: dots to drag (a dotted ring for a lap point).
// - Drawing (mode 'draw', the outline or a hole): each click on the map adds a corner; click the first corner or press
//   Enter to finish, Backspace takes the last one back, Escape cancels.
// - Placing a point (mode 'place'): the next click on the map is where that registered point goes; Escape cancels.
// Drags preview every move and undo as one step (checkpoint when a drag starts).
import { useEffect, useRef, useState } from 'react';
import { Marker, type GeoJSONSource, type Map as MapLibreMap, type MapMouseEvent } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import type { LngLat } from '@ardsley-park-sound-walk/core';
import { BEHAVIORS } from '@ardsley-park-sound-walk/walk';
import type { Draft, DraftZone, ZoneDraft } from './useZoneDraft';

// The zone being edited, by id.
export type Selection = string | null;

// Drawing `ring`: 0 the outline, 1 and up a hole (one past the last is a new hole).
export type EditMode = { kind: 'idle' } | { kind: 'draw'; ring: number } | { kind: 'place'; point: string };

// Every registered point, by id.
const REGISTERED_POINTS = new Map(BEHAVIORS.flatMap((b) => (b.points ?? []).map((p) => [p.id, p] as const)));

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
  // A drawing finished (at least 3 corners) for the ring in the mode, or null when it was cancelled.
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

// A zone's rings: its outline, then its holes (none while it isn't placed).
export const ringsOf = (zone: DraftZone): LngLat[][] => (zone.corners ? [zone.corners, ...zone.holes] : []);

// Changes one ring of a zone: 0 the outline, 1 and up a hole.
export const setRing = (draft: Draft, zone: string, ring: number, change: (corners: LngLat[]) => LngLat[]): Draft => ({
  ...draft,
  zones: draft.zones.map((z) => {
    if (z.id !== zone || !z.corners) return z;
    if (ring === 0) return { ...z, corners: change(z.corners) };
    return { ...z, holes: z.holes.map((h, k) => (k === ring - 1 ? change(h) : h)) };
  }),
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

  const zone = selection ? draft?.zones.find((z) => z.id === selection) : undefined;
  const rings = zone ? ringsOf(zone) : [];
  // While drawing, the ring being redrawn is left out, and the others have no handles.
  const drawingRing = mode.kind === 'draw' ? mode.ring : null;
  const handleRings = drawingRing === null ? rings : [];
  const points = draft?.points.filter((p) => p.zone === selection && p.position) ?? [];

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
    rings.forEach((corners, r) => {
      if (r === drawingRing || corners.length < 2) return;
      features.push({
        type: 'Feature',
        properties: { kind: 'outline' },
        geometry: { type: 'LineString', coordinates: [...corners, corners[0]] },
      });
    });
    if (mode.kind === 'draw' && drawing.length > 0) {
      const line = cursor ? [...drawing, cursor] : drawing;
      features.push({
        type: 'Feature',
        properties: { kind: 'drawing' },
        geometry: { type: 'LineString', coordinates: line },
      });
      if (line.length >= 3) {
        features.push({
          type: 'Feature',
          properties: {},
          geometry: { type: 'Polygon', coordinates: [[...line, line[0]]] },
        });
      }
    }
    map?.getSource<GeoJSONSource>(SOURCE)?.setData({ type: 'FeatureCollection', features });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rings follows zone
  }, [map, zone, drawingRing, drawing, cursor]);

  // Corner and midpoint handles, per ring. Rebuilt when corners are added or removed; a drag only moves them (below),
  // so the handle being dragged stays put under the mouse.
  const cornerMarkers = useRef<Marker[][]>([]);
  const midMarkers = useRef<Marker[][]>([]);
  const shape = handleRings.map((r) => r.length).join(',');
  const zoneId = zone?.id ?? null;
  useEffect(() => {
    if (!map || !zoneId || !shape) return;
    const current = (r: number) => {
      const z = latest.current.draft?.zones.find((x) => x.id === zoneId);
      return (z ? ringsOf(z) : [])[r] ?? [];
    };
    const counts = shape.split(',').map(Number);
    const cornerHandles = counts.map((count, r) =>
      Array.from({ length: count }, (_, i) => {
        const el = handle(
          { width: '12px', height: '12px', background: '#fff', border: `2px solid ${EDIT_COLOR}`, cursor: 'move' },
          'Drag to move. Right-click to delete.',
        );
        const m = new Marker({ element: el, draggable: true }).setLngLat(current(r)[i]).addTo(map);
        m.on('dragstart', () => latest.current.zoneDraft.checkpoint());
        m.on('drag', () =>
          latest.current.zoneDraft.preview((d) =>
            setRing(d, zoneId, r, (c) => c.map((p, j) => (j === i ? toLngLat(m) : p))),
          ),
        );
        el.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (current(r).length > 3)
            latest.current.zoneDraft.edit((d) => setRing(d, zoneId, r, (c) => c.filter((_, j) => j !== i)));
        });
        return m;
      }),
    );
    const midHandles = counts.map((count, r) =>
      Array.from({ length: count }, (_, i) => {
        const el = handle(
          {
            width: '10px',
            height: '10px',
            borderRadius: '50%',
            background: EDIT_COLOR,
            opacity: '0.55',
            border: '1px solid #fff',
          },
          'Click or drag to add a corner',
        );
        const c = current(r);
        const m = new Marker({ element: el, draggable: true })
          .setLngLat(midpoint(c[i], c[(i + 1) % c.length]))
          .addTo(map);
        const insert = (at: LngLat) =>
          latest.current.zoneDraft.edit((d) =>
            setRing(d, zoneId, r, (cs) => [...cs.slice(0, i + 1), at, ...cs.slice(i + 1)]),
          );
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
      }),
    );
    cornerMarkers.current = cornerHandles;
    midMarkers.current = midHandles;
    return () => {
      for (const m of [...cornerHandles.flat(), ...midHandles.flat()]) m.remove();
      cornerMarkers.current = [];
      midMarkers.current = [];
    };
  }, [map, zoneId, shape]);

  useEffect(() => {
    if (!map) return;
    const ringsNow = handleRings;
    const next = (r: number, i: number) => ringsNow[r][(i + 1) % ringsNow[r].length];
    cornerMarkers.current.forEach((ms, r) => ms.forEach((m, i) => ringsNow[r]?.[i] && m.setLngLat(ringsNow[r][i])));
    midMarkers.current.forEach((ms, r) =>
      ms.forEach((m, i) => ringsNow[r]?.[i] && m.setLngLat(midpoint(ringsNow[r][i], next(r, i)))),
    );
    // A midpoint between corners close together on screen would sit on top of them: hidden until zoomed in.
    const spaceMidpoints = () =>
      midMarkers.current.forEach((ms, r) =>
        ms.forEach((m, i) => {
          if (!ringsNow[r]?.[i]) return;
          const gap = map.project(ringsNow[r][i]).dist(map.project(next(r, i)));
          m.getElement().style.visibility = gap < MIN_MIDPOINT_GAP_PX ? 'hidden' : '';
        }),
      );
    spaceMidpoints();
    map.on('zoom', spaceMidpoints);
    return () => {
      map.off('zoom', spaceMidpoints);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handleRings follows zone and the mode
  }, [map, zone, drawingRing, shape]);

  // Point handles, the same way: rebuilt when points are placed or removed, moved otherwise.
  const pointMarkers = useRef(new Map<string, Marker>());
  const pointIds = points.map((p) => p.id).join(',');
  useEffect(() => {
    if (!map || !pointIds) return;
    const markers = new Map<string, Marker>();
    for (const id of pointIds.split(',')) {
      const position = latest.current.draft?.points.find((p) => p.id === id)?.position;
      const registered = REGISTERED_POINTS.get(id);
      if (!position || !registered) continue;
      const el = handle(
        {
          width: '22px',
          height: '22px',
          borderRadius: '50%',
          border: `3px ${registered.kind === 'lap' ? 'dotted' : 'solid'} ${EDIT_COLOR}`,
          background: 'rgba(255,255,255,0.35)',
          cursor: 'move',
        },
        `${registered.name} (${registered.kind} point): drag to move`,
      );
      el.addEventListener('click', (e) => e.stopPropagation());
      const m = new Marker({ element: el, draggable: true }).setLngLat(position).addTo(map);
      m.on('dragstart', () => latest.current.zoneDraft.checkpoint());
      m.on('drag', () =>
        latest.current.zoneDraft.preview((d) => ({
          ...d,
          points: d.points.map((p) => (p.id === id ? { ...p, position: toLngLat(m) } : p)),
        })),
      );
      markers.set(id, m);
    }
    pointMarkers.current = markers;
    return () => {
      for (const m of markers.values()) m.remove();
      pointMarkers.current = new Map();
    };
  }, [map, pointIds]);

  useEffect(() => {
    for (const p of points) if (p.position) pointMarkers.current.get(p.id)?.setLngLat(p.position);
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
        first ? 'Click to finish' : '',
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
