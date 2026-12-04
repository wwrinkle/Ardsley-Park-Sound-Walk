// The zone preview's engine, a plain store outside React (like walkPlayback): the audio and the transport outlive any
// render, and saving a zone file swaps its code in here, so the music keeps its place. React subscribes to it
// (useSyncExternalStore).
//
// Only the behaviors' module is hot-swapped. Nothing else that this page imports may import it at runtime, or Vite
// would reload the page on every save and stop the music: that's why the mixer takes the behaviors as an argument,
// and why this imports the walk package's single-module entry points (its package.json `exports`) rather than its
// index, which loads the walk's own playback and so the behaviors.
import { parseZoneData, type Zone } from '@ardsley-park-sound-walk/core';
import { BEHAVIORS, type Behavior } from '@ardsley-park-sound-walk/walk/behaviors';
import { createZoneMixer } from '@ardsley-park-sound-walk/walk/mixer';
import { loadSamples } from '@ardsley-park-sound-walk/walk/samples';
import { SAMPLE_FILES } from '@ardsley-park-sound-walk/walk/sample-files';
import { DEFAULT_CONTROLS, previewValues, type PreviewControls } from '@ardsley-park-sound-walk/walk/preview-values';
import {
  setOutputMuted,
  startWalkAudio,
  toneMixerAudio,
  walkTransport,
} from '@ardsley-park-sound-walk/walk/tone-audio';

export type PreviewStatus = 'stopped' | 'starting' | 'playing';

export type PreviewState = {
  status: PreviewStatus;
  // The registered zones, as of the last save.
  behaviors: readonly Behavior[];
  // The zones being heard, and each one's level.
  selected: readonly string[];
  levels: Readonly<Record<string, number>>;
  controls: PreviewControls;
  muted: boolean;
  // Why the audio didn't start, or why the last save didn't take.
  error: string | null;
  zoneErrors: Readonly<Record<string, string>>;
  // Bumped by each save that was swapped in, to show it landed.
  saves: number;
};

const message = (err: unknown) => String((err as Error)?.message ?? err);

const initialZone = (): string => {
  const asked = new URLSearchParams(window.location.search).get('zone');
  return BEHAVIORS.some((b) => b.id === asked) ? asked! : BEHAVIORS[0].id;
};

let state: PreviewState = {
  status: 'stopped',
  behaviors: BEHAVIORS,
  selected: [initialZone()],
  levels: {},
  controls: DEFAULT_CONTROLS,
  muted: false,
  error: null,
  zoneErrors: {},
  saves: 0,
};

const listeners = new Set<() => void>();
const set = (patch: Partial<PreviewState>) => {
  state = { ...state, ...patch };
  for (const listener of [...listeners]) listener();
};

const mixer = createZoneMixer(toneMixerAudio, BEHAVIORS, {
  onError: (id, err) => set({ zoneErrors: { ...state.zoneErrors, [id]: message(err) } }),
});

// Where the zones are, for a behavior that reads its outline. A zone not placed yet still plays, with an empty one.
let placed: Zone[] = [];
async function loadPlacedZones() {
  try {
    const response = await fetch('/api/zone-data');
    placed = parseZoneData(await response.json(), state.behaviors).zones;
  } catch (err) {
    console.warn('[preview] could not read the zone data', err);
  }
}

export const levelOf = (s: PreviewState, id: string) => s.levels[id] ?? 1;

function applyScene() {
  if (state.status !== 'playing') return;
  const zones = state.selected.map(
    (id): Zone =>
      placed.find((zone) => zone.id === id) ?? {
        id,
        name: state.behaviors.find((b) => b.id === id)?.name ?? id,
        softEdge: 0,
        ring: [],
        holes: [],
      },
  );
  const levels = Object.fromEntries(state.selected.map((id) => [id, levelOf(state, id)]));
  mixer.update(zones, previewValues(levels, state.controls, state.behaviors));
}

function showInUrl(selected: readonly string[]) {
  const url = new URL(window.location.href);
  if (selected.length === 1) url.searchParams.set('zone', selected[0]);
  else url.searchParams.delete('zone');
  window.history.replaceState(null, '', url);
}

const select = (selected: readonly string[]) => {
  // Errors from zones no longer heard don't matter.
  const zoneErrors = Object.fromEntries(Object.entries(state.zoneErrors).filter(([id]) => selected.includes(id)));
  set({ selected, zoneErrors });
  showInUrl(selected);
  applyScene();
};

// Bumped by every play and stop: a play still starting does nothing after a newer stop.
let run = 0;

export const preview = {
  getSnapshot: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  // From a click: browsers only start audio from a user gesture.
  async play() {
    if (state.status !== 'stopped') return;
    const current = ++run;
    set({ status: 'starting', error: null });
    try {
      await startWalkAudio();
      await Promise.all([loadPlacedZones(), loadSamples(SAMPLE_FILES)]);
      if (current !== run) return;
      walkTransport().start();
      set({ status: 'playing' });
      applyScene();
    } catch (err) {
      if (current === run) set({ status: 'stopped', error: message(err) });
    }
  },
  stop() {
    run++;
    mixer.stop();
    walkTransport().stop();
    set({ status: 'stopped' });
  },
  setMuted(muted: boolean) {
    setOutputMuted(muted);
    set({ muted });
  },

  solo(id: string) {
    select([id]);
  },
  toggleLayer(id: string) {
    const next = state.selected.includes(id) ? state.selected.filter((z) => z !== id) : [...state.selected, id];
    // One zone always stays selected.
    if (next.length > 0) select(next);
  },
  setLevel(id: string, level: number) {
    set({ levels: { ...state.levels, [id]: level } });
    applyScene();
  },
  setControls(patch: Partial<PreviewControls>) {
    set({ controls: { ...state.controls, ...patch } });
    applyScene();
  },
  setDistance(id: string, meters: number) {
    preview.setControls({ distances: { ...state.controls.distances, [id]: meters } });
  },
  setBearing(id: string, degrees: number) {
    preview.setControls({ bearings: { ...state.controls.bearings, [id]: degrees } });
  },
  setLap(id: string, lap: { laps: number; progress: number }) {
    preview.setControls({ laps: { ...state.controls.laps, [id]: lap } });
  },
};

function swapBehaviors(behaviors: readonly Behavior[]) {
  set({ behaviors, zoneErrors: {}, error: null, saves: state.saves + 1 });
  mixer.setBehaviors(behaviors);
}

if (import.meta.hot) {
  let waitingForSwap = false;
  import.meta.hot.accept('@ardsley-park-sound-walk/walk/behaviors', (module) => {
    // No module: it threw as it loaded, which vite:afterUpdate reports.
    if (!module) return;
    waitingForSwap = false;
    swapBehaviors(module.BEHAVIORS as readonly Behavior[]);
  });
  import.meta.hot.on('vite:beforeUpdate', (payload) => {
    if (payload.updates.some((u) => u.acceptedPath.includes('/behaviors/'))) waitingForSwap = true;
  });
  // A zone file that throws as it loads never reaches accept(); Vite only logs it.
  import.meta.hot.on('vite:afterUpdate', () => {
    if (!waitingForSwap) return;
    waitingForSwap = false;
    set({ error: 'The saved code failed to load (see the browser console). Still playing the last version.' });
  });
  // Ctrl+Shift+B in VS Code, with this page open (scripts/preview-zone.mjs).
  import.meta.hot.on('ardsley-park-sound-walk:preview-zone', ({ id, zone }: { id: string; zone: string | null }) => {
    import.meta.hot?.send('ardsley-park-sound-walk:preview-ack', { id });
    if (zone && state.behaviors.some((b) => b.id === zone)) preview.solo(zone);
  });
}
