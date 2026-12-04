// The admin: the web walker's rich view (the same map, dot, playback and metadata panel, apps/walker/App.tsx), with a
// Zones tab beside Metadata. The Zones tab edits walk-data/zone-data.json: the registered zones' polygons and soft
// edges, and where their registered points are. Playback follows every edit at once, so a change can be heard where it's made; Save writes
// the file (useZoneDraft).
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { boundsCenter, unitSystemForLocale, type LngLat, type UnitSystem } from '@ardsley-park-sound-walk/core';
import { SoundMap } from '@ardsley-park-sound-walk/map';
import {
  activePointIds,
  PARK_LABELS,
  pointLabels,
  startWalkAudio,
  TILE_BOUNDS,
  useMetadata,
  useWalk,
  useWalkPlayback,
  WALK_BOUNDS,
  WALK_OVERLAY,
  WEATHER_STATION,
} from '@ardsley-park-sound-walk/walk';
import tilesPath from '../../../walk-data/map.pmtiles?url';
import { LicensesPanel } from './LicensesPanel';
import { MetadataPanel } from './MetadataPanel';
import { ZonesPanel } from './ZonesPanel';
import { useZoneDraft } from './useZoneDraft';
import { useZoneEditing, type EditMode, type Selection } from './useZoneEditing';

const TILES_URL = `pmtiles://${new URL(tilesPath, window.location.href).href}`;
const INITIAL_OVERRIDES = { position: boundsCenter(WALK_BOUNDS) };
const LOCALE_UNITS = unitSystemForLocale(Intl.DateTimeFormat().resolvedOptions().locale);
const NO_FEATURES: FeatureCollection = { type: 'FeatureCollection', features: [] };

export function App() {
  const [started, setStarted] = useState(false);
  return started ? <Admin /> : <StartScreen onStarted={() => setStarted(true)} />;
}

// One big Start button, as on the web walker. Creating the audio engine inside the click lets the browser start its
// AudioContext.
function StartScreen({ onStarted }: { onStarted: () => void }) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = () => {
    setStarting(true);
    setError(null);
    startWalkAudio().then(onStarted, (err: unknown) => {
      setError(String((err as Error)?.message ?? err));
      setStarting(false);
    });
  };
  return (
    <div className="start">
      <button className="start-button" disabled={starting} onClick={start} aria-label="Start">
        <span className="start-icon">▶</span>
        <span className="start-label">{starting ? 'Starting…' : 'Start'}</span>
      </button>
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}

type Tab = 'metadata' | 'zones' | 'licenses';

function Admin() {
  const zoneDraft = useZoneDraft();
  const { draft, parsed, dirty, edit, undo, canUndo, saveNow, save } = zoneDraft;
  const zones = useMemo(() => parsed?.zones ?? [], [parsed]);
  const points = useMemo(() => parsed?.points ?? [], [parsed]);
  const zoneGeoJSON = (parsed?.geojson as FeatureCollection | undefined) ?? NO_FEATURES;

  const walk = useWalk({
    fix: null,
    zones,
    points,
    weatherStation: WEATHER_STATION,
    initialOverrides: INITIAL_OVERRIDES,
  });
  const rows = useMetadata(walk, LOCALE_UNITS);
  const { values, live } = walk;
  const activePoints = activePointIds(points, values);
  // The units of the distances on the map: one choice for every point, kept while moving between zones.
  const [distanceUnits, setDistanceUnits] = useState<UnitSystem>(LOCALE_UNITS);
  const labels = useMemo(() => pointLabels(points, values, distanceUnits), [points, values, distanceUnits]);
  // Silences the output only; the walk keeps playing underneath. For this session.
  const [muted, setMuted] = useState(false);
  const playback = useWalkPlayback(zones, values, muted);

  const [tab, setTab] = useState<Tab>('metadata');
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [mode, setMode] = useState<EditMode>({ kind: 'idle' });
  // Leaving the zones tab, or selecting another zone, ends a drawing or placing.
  const select = useCallback((next: Selection) => {
    setSelection(next);
    setMode({ kind: 'idle' });
  }, []);
  const showTab = (next: Tab) => {
    setTab(next);
    if (next !== 'zones') select(null);
  };

  const onDrawn = useCallback(
    (corners: LngLat[] | null) => {
      if (corners && selection && mode.kind === 'draw') {
        const ring = mode.ring;
        edit((d) => ({
          ...d,
          zones: d.zones.map((z) => {
            if (z.id !== selection) return z;
            // A new outline starts without holes; a hole past the last one is added.
            if (ring === 0) return { ...z, corners, holes: z.corners ? z.holes : [] };
            const holes = [...z.holes];
            holes[ring - 1] = corners;
            return { ...z, holes };
          }),
        }));
      }
      setMode({ kind: 'idle' });
    },
    [selection, mode, edit],
  );
  const onPlaced = useCallback(
    (position: LngLat | null) => {
      if (position && mode.kind === 'place') {
        const id = mode.point;
        edit((d) => ({ ...d, points: d.points.map((p) => (p.id === id ? { ...p, position } : p)) }));
      }
      setMode({ kind: 'idle' });
    },
    [mode, edit],
  );
  useZoneEditing({ map, draft, selection, mode, zoneDraft, onDrawn, onPlaced });

  // Ctrl+Z undoes the last zone edit and Ctrl+S saves, outside text fields.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === 's') {
        e.preventDefault();
        void saveNow();
      } else if (e.key === 'z' && !(e.target instanceof HTMLInputElement) && mode.kind === 'idle') {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [saveNow, undo, mode.kind]);

  const anyEdited = Object.keys(walk.overrides).some((key) => key !== 'position' || live.position !== null);
  const errors = parsed?.errors.length ?? 0;
  const status = zoneDraft.loadError
    ? `Can't load zone-data.json: ${zoneDraft.loadError}`
    : !playback.inWalk
      ? 'Walk into the park to hear the music.'
      : playback.state === 'starting'
        ? 'Starting the music…'
        : null;

  return (
    <div className="app">
      <div className="map-area">
        <SoundMap
          tilesUrl={TILES_URL}
          bounds={WALK_BOUNDS}
          maxBounds={TILE_BOUNDS}
          minZoom={14}
          view="rich"
          overlay={WALK_OVERLAY}
          zones={zoneGeoJSON}
          activePoints={activePoints}
          pointLabels={labels}
          parkLabels={PARK_LABELS}
          pin={values.position}
          pinMoved
          onPinChange={(p) => walk.setOverride('position', p)}
          onMap={setMap}
          tapMovesPin={mode.kind === 'idle'}
        />
        <button
          className="units"
          onClick={() => setDistanceUnits((u) => (u === 'metric' ? 'us' : 'metric'))}
          title={distanceUnits === 'metric' ? 'Distances in meters; show feet' : 'Distances in feet; show meters'}
        >
          <span className={distanceUnits === 'metric' ? 'unit-on' : 'muted'}>m</span>
          <span className="muted"> / </span>
          <span className={distanceUnits === 'us' ? 'unit-on' : 'muted'}>ft</span>
        </button>
        <button
          className="mute"
          onClick={() => setMuted((m) => !m)}
          aria-label={muted ? 'Unmute' : 'Mute'}
          title={muted ? 'Unmute' : 'Mute'}
        >
          {muted ? '🔇' : '🔊'}
        </button>
      </div>
      {status || playback.error ? (
        <div className="bar">
          {status ? <p className="note">{status}</p> : null}
          {playback.error ? <p className="error">{playback.error}</p> : null}
        </div>
      ) : null}
      <div className="panel">
        <div className="panel-head">
          <div className="tabs" role="tablist">
            <button
              role="tab"
              aria-selected={tab === 'metadata'}
              className={`tab${tab === 'metadata' ? ' on' : ''}`}
              onClick={() => showTab('metadata')}
            >
              Metadata
            </button>
            <button
              role="tab"
              aria-selected={tab === 'zones'}
              className={`tab${tab === 'zones' ? ' on' : ''}`}
              onClick={() => showTab('zones')}
            >
              Zones{dirty ? ' •' : ''}
            </button>
            <button
              role="tab"
              aria-selected={tab === 'licenses'}
              className={`tab${tab === 'licenses' ? ' on' : ''}`}
              onClick={() => showTab('licenses')}
            >
              Licenses
            </button>
          </div>
          {tab === 'metadata' && anyEdited ? (
            <button className="button accent" onClick={walk.revertAll}>
              Revert all
            </button>
          ) : null}
          {tab === 'zones' ? (
            <div className="actions">
              {save.message && !dirty ? (
                <span className={`small ${save.status === 'failed' ? 'error' : 'muted'}`}>{save.message}</span>
              ) : null}
              {save.status === 'failed' && dirty ? <span className="small error">{save.message}</span> : null}
              <button className="button" disabled={!canUndo || mode.kind !== 'idle'} onClick={undo} title="Ctrl+Z">
                Undo
              </button>
              <button className="button" disabled={!dirty} onClick={() => void zoneDraft.discard()}>
                Discard
              </button>
              <button
                className="button primary"
                disabled={!dirty || errors > 0 || save.status === 'saving'}
                onClick={() => void saveNow()}
                title={errors > 0 ? 'Fix the problems listed first' : 'Ctrl+S'}
              >
                {save.status === 'saving' ? 'Saving…' : 'Save'}
              </button>
            </div>
          ) : null}
        </div>
        {tab === 'metadata' ? (
          <MetadataPanel rows={rows} note={walk.weatherError ? `Weather: ${walk.weatherError}` : null} />
        ) : tab === 'licenses' ? (
          <LicensesPanel />
        ) : (
          <ZonesPanel
            zoneDraft={zoneDraft}
            values={values}
            selection={selection}
            onSelect={select}
            mode={mode}
            onMode={setMode}
          />
        )}
      </div>
    </div>
  );
}
