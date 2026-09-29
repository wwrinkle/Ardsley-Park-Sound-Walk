// The zones and points being edited (docs/ARCHITECTURE.md, section 5.2). The zones are the registered behaviors
// (BEHAVIORS, packages/walk): every one has a place in the draft, with or without a polygon, and none can be added or
// removed here. Points can. Every edit is parsed again at once (parseWalkData), so the map and playback follow the draft
// before it's saved. Saving writes walk-data/zone-data.json through the dev server (vite.config.ts).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatZoneData,
  ID_PATTERN,
  zoneDataFile,
  type DistancePoint,
  type LapSettings,
  type LngLat,
  type ParsedZoneData,
} from '@sound-walk/core';
import { BEHAVIORS, parseWalkData } from '@sound-walk/walk';

export type DraftZone = {
  id: string;
  // The corners, without the closing repeat of the first; null while the zone isn't placed.
  corners: LngLat[] | null;
  softEdge: number;
};

export type DraftPoint = {
  // Stays the same while the point's id is edited, for React keys and the map's handles.
  key: string;
  id: string;
  name: string;
  zone: string | null;
  position: LngLat;
  laps: LapSettings | null;
};

export type Draft = { zones: DraftZone[]; points: DraftPoint[] };

const API = '/api/zone-data';
const UNDO_LIMIT = 200;

let nextKey = 0;
export const newPointKey = () => `p${++nextKey}`;

function draftFrom(parsed: ParsedZoneData): Draft {
  return {
    zones: BEHAVIORS.map(({ id }) => {
      const zone = parsed.zones.find((z) => z.id === id);
      return { id, corners: zone ? zone.ring.slice(0, -1) : null, softEdge: zone?.softEdge ?? 0 };
    }),
    points: parsed.points.map((p) => ({ key: newPointKey(), ...p })),
  };
}

// The draft as zone-data.json: zones with fewer than 3 corners aren't placed yet.
function fileJson(draft: Draft) {
  const zones = draft.zones.flatMap(({ id, corners, softEdge }) =>
    corners && corners.length >= 3 ? [{ id, softEdge, ring: [...corners, corners[0]] }] : []
  );
  const points: DistancePoint[] = draft.points.map(({ key: _, ...p }) => p);
  return zoneDataFile(zones, points);
}

export type SaveState = { status: 'idle' | 'saving' | 'saved' | 'failed'; message?: string };

export function useZoneDraft() {
  const [draft, setDraftState] = useState<Draft | null>(null);
  // The draft as of the last change, so edits build on each other within one event (a drag's moves).
  const current = useRef<Draft | null>(null);
  const setDraft = useCallback((next: Draft) => {
    current.current = next;
    setDraftState(next);
  }, []);
  // What the file holds now, formatted: the draft is unsaved while its own text differs.
  const [savedText, setSavedText] = useState<string | null>(null);
  // Problems in the file as loaded. Saving writes only what parsed, so these features would be dropped.
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [save, setSave] = useState<SaveState>({ status: 'idle' });
  const undoStack = useRef<Draft[]>([]);
  const [canUndo, setCanUndo] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(API);
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      const parsed = parseWalkData(await res.json());
      const loaded = draftFrom(parsed);
      setDraft(loaded);
      setSavedText(formatZoneData(fileJson(loaded)));
      setLoadErrors(parsed.errors);
      setLoadError(null);
      undoStack.current = [];
      setCanUndo(false);
    } catch (err) {
      setLoadError(String((err as Error)?.message ?? err));
    }
  }, [setDraft]);

  useEffect(() => {
    void load();
  }, [load]);

  // The draft checked as the file would be: what the map and playback use, and the errors that block saving.
  const parsed = useMemo(() => (draft ? parseWalkData(fileJson(draft)) : null), [draft]);
  const text = useMemo(() => (draft ? formatZoneData(fileJson(draft)) : null), [draft]);
  const dirty = text !== null && text !== savedText;

  // An edit that can be undone. `preview` changes the draft without an undo step: a drag calls `checkpoint` when it
  // starts and previews every move, so the whole drag undoes at once.
  const checkpoint = useCallback(() => {
    if (!current.current) return;
    undoStack.current = [...undoStack.current.slice(-UNDO_LIMIT + 1), current.current];
    setCanUndo(true);
  }, []);
  const preview = useCallback(
    (change: (draft: Draft) => Draft) => {
      if (current.current) setDraft(change(current.current));
    },
    [setDraft]
  );
  const edit = useCallback(
    (change: (draft: Draft) => Draft) => {
      checkpoint();
      preview(change);
    },
    [checkpoint, preview]
  );
  const undo = useCallback(() => {
    const previous = undoStack.current.pop();
    if (previous) setDraft(previous);
    setCanUndo(undoStack.current.length > 0);
  }, [setDraft]);

  const saveNow = useCallback(async () => {
    if (!parsed || parsed.errors.length > 0 || !text) return;
    setSave({ status: 'saving' });
    try {
      const res = await fetch(API, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: text });
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      setSavedText(text);
      setLoadErrors([]);
      setSave({ status: 'saved', message: 'Saved to walk-data/zone-data.json' });
    } catch (err) {
      setSave({ status: 'failed', message: String((err as Error)?.message ?? err) });
    }
  }, [parsed, text]);

  // Leaving with unsaved edits asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  return {
    draft,
    parsed,
    dirty,
    loadError,
    loadErrors,
    save,
    saveNow,
    // Back to the file as saved.
    discard: load,
    edit,
    preview,
    checkpoint,
    undo,
    canUndo,
  };
}

export type ZoneDraft = ReturnType<typeof useZoneDraft>;

// A point id no zone or point has yet: "<base>", then "<base>-2", "<base>-3"...
export function freePointId(draft: Draft, base: string): string {
  const taken = new Set([...draft.zones.map((z) => z.id), ...draft.points.map((p) => p.id)]);
  const clean = ID_PATTERN.test(base) ? base : 'point';
  if (!taken.has(clean)) return clean;
  let n = 2;
  while (taken.has(`${clean}-${n}`)) n++;
  return `${clean}-${n}`;
}
