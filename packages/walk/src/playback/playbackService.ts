// The walk's playback, as a plain service outside React (like weatherService.ts): the audio engine outlives any one
// render or effect, so React tells it what to play (useWalkPlayback) and subscribes to its state instead of driving
// the engine from effects. The engine itself is behind PlaybackEngine (tonePlayback.ts in the apps, a fake in the
// tests).
//
// start() and stop() are safe to repeat and to interleave: a stop() while a start is still loading wins, and the
// start after it (StrictMode's second mount) picks the load up where it is instead of loading again. The scene and
// the mute are kept, so whatever was asked for last is what plays once the engine is up.
import type { Zone } from '@ardsley-park-sound-walk/core';
import type { WalkValues } from '../values/walkValues';
import type { ZoneDebug } from '../debug/zoneDebug';

export type PlaybackState = 'stopped' | 'starting' | 'playing' | 'failed';

export type PlaybackStatus = {
  state: PlaybackState;
  // Why the last start failed, or null.
  error: string | null;
};

// What to play: the zones and the walk's values now.
export type WalkScene = { zones: Zone[]; values: WalkValues; zoneDebug?: ZoneDebug };

// A set of samples to register before playback starts (SAMPLE_FILES, the zone-debug clips). Each set is loaded once, by
// identity.
export type SampleSet = Record<string, unknown>;

export type PlaybackScheduler = {
  setScene(scene: WalkScene): void;
  start(): void;
  stop(): void;
};

export type PlaybackEngine = {
  // The engine's scheduler, created on the first call; later calls return the same one.
  scheduler(): Promise<PlaybackScheduler>;
  loadSamples(samples: SampleSet): Promise<void>;
  // Silences the output only. Called again after every scheduler start, in case the start replaced the output.
  setMuted(muted: boolean): void;
};

export type PlaybackService = {
  // Starts playback (creating the engine and loading `samples` first), or keeps it going.
  start(samples?: readonly SampleSet[]): void;
  stop(): void;
  // What to play: the mix follows it without a restart.
  setScene(scene: WalkScene): void;
  setMuted(muted: boolean): void;
  // The current status. The same object until it changes (what useSyncExternalStore needs).
  getSnapshot(): PlaybackStatus;
  // Calls listener after every change; returns the unsubscribe.
  subscribe(listener: () => void): () => void;
};

export function createPlaybackService(engine: PlaybackEngine, options: { log?: boolean } = {}): PlaybackService {
  const log = options.log ?? true;
  let status: PlaybackStatus = { state: 'stopped', error: null };
  let scene: WalkScene | null = null;
  let muted = false;
  let scheduler: PlaybackScheduler | null = null;
  // Bumped by every start and stop: a start that finishes loading after a newer start or stop does nothing.
  let run = 0;
  const loads = new Map<SampleSet, Promise<void>>();
  const listeners = new Set<() => void>();

  const set = (next: PlaybackStatus) => {
    status = next;
    for (const listener of [...listeners]) listener();
  };

  const load = (samples: SampleSet) => {
    let loading = loads.get(samples);
    if (!loading) {
      loading = engine.loadSamples(samples);
      // A failed load is tried again on the next start.
      loading.catch(() => loads.delete(samples));
      loads.set(samples, loading);
    }
    return loading;
  };

  return {
    start(samples = []) {
      if (status.state === 'starting' || status.state === 'playing') return;
      const current = ++run;
      set({ state: 'starting', error: null });
      void (async () => {
        const s = await engine.scheduler();
        await Promise.all(samples.map(load));
        if (current !== run) return;
        scheduler = s;
        if (scene) s.setScene(scene);
        s.start();
        engine.setMuted(muted);
        set({ state: 'playing', error: null });
      })().catch((err: unknown) => {
        if (log) console.warn('[walk] playback failed', err);
        if (current !== run) return;
        set({ state: 'failed', error: String((err as Error)?.message ?? err) });
      });
    },
    stop() {
      run++;
      if (status.state === 'playing') scheduler?.stop();
      if (status.state !== 'stopped') set({ state: 'stopped', error: null });
    },
    setScene(next) {
      scene = next;
      if (status.state === 'playing') scheduler?.setScene(next);
    },
    setMuted(next) {
      muted = next;
      if (status.state === 'playing') engine.setMuted(next);
    },
    getSnapshot: () => status,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
