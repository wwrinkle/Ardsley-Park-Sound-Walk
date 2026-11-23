import { createPlaybackService, type PlaybackEngine, type SampleSet, type WalkScene } from './playbackService';

const SCENE: WalkScene = { zones: [], values: {} as WalkScene['values'] };

// A fake engine whose sample loads the test settles by hand, recording what the service asked of it.
function setup() {
  const calls: string[] = [];
  const loads: { samples: SampleSet; resolve: () => void; reject: (e: Error) => void }[] = [];
  const engine: PlaybackEngine = {
    scheduler: async () => ({
      setScene: (s) => calls.push(s === SCENE ? 'setScene' : 'setScene other'),
      start: () => calls.push('start'),
      stop: () => calls.push('stop'),
    }),
    loadSamples: (samples) =>
      new Promise<void>((resolve, reject) => {
        calls.push('load');
        loads.push({ samples, resolve, reject });
      }),
    setMuted: (muted) => calls.push(`muted ${muted}`),
  };
  const service = createPlaybackService(engine, { log: false });
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return { service, calls, loads, flush };
}

const SAMPLES: SampleSet = { a: 'a.wav' };

test('starts after the samples load, with the scene and mute asked for meanwhile', async () => {
  const { service, calls, loads, flush } = setup();
  service.start([SAMPLES]);
  expect(service.getSnapshot().state).toBe('starting');
  service.setScene(SCENE);
  service.setMuted(true);
  await flush();
  expect(calls).toEqual(['load']);
  loads[0].resolve();
  await flush();
  expect(calls).toEqual(['load', 'setScene', 'start', 'muted true']);
  expect(service.getSnapshot()).toEqual({ state: 'playing', error: null });
});

test("StrictMode's start, stop, start loads once and starts once", async () => {
  const { service, calls, loads, flush } = setup();
  service.start([SAMPLES]);
  service.stop();
  service.start([SAMPLES]);
  await flush();
  expect(loads).toHaveLength(1);
  loads[0].resolve();
  await flush();
  expect(calls.filter((c) => c === 'start')).toHaveLength(1);
  expect(service.getSnapshot().state).toBe('playing');
});

test('a stop while loading wins', async () => {
  const { service, calls, loads, flush } = setup();
  service.start([SAMPLES]);
  await flush();
  service.stop();
  loads[0].resolve();
  await flush();
  expect(calls).toEqual(['load']);
  expect(service.getSnapshot().state).toBe('stopped');
});

test('stop stops a playing scheduler; changes then wait for the next start', async () => {
  const { service, calls, loads, flush } = setup();
  service.start([SAMPLES]);
  await flush();
  loads[0].resolve();
  await flush();
  service.stop();
  service.setScene(SCENE);
  expect(calls.at(-1)).toBe('stop');
  service.start([SAMPLES]);
  await flush();
  // The samples are loaded already.
  expect(loads).toHaveLength(1);
  expect(calls.slice(-3)).toEqual(['setScene', 'start', 'muted false']);
});

test('a failed start reports its error, and the next start loads again', async () => {
  const { service, loads, flush } = setup();
  const seen: string[] = [];
  service.subscribe(() => seen.push(service.getSnapshot().state));
  service.start([SAMPLES]);
  await flush();
  loads[0].reject(new Error('no file'));
  await flush();
  expect(service.getSnapshot()).toEqual({ state: 'failed', error: 'no file' });
  service.start([SAMPLES]);
  await flush();
  expect(loads).toHaveLength(2);
  loads[1].resolve();
  await flush();
  expect(seen).toEqual(['starting', 'failed', 'starting', 'playing']);
});
