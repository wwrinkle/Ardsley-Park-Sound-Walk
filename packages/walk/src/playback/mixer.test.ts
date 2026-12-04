import type { Zone } from '@ardsley-park-sound-walk/core';
import {
  BEHAVIORS,
  type Behavior,
  type BehaviorContext,
  type BehaviorSound,
  type PointDefinition,
  type PointValue,
  type ZoneOutput,
} from '../behaviors';
import { createZoneMixer, FADE_OUT_S, LEVEL_RAMP_S, type MixerAudio } from './mixer';
import type { WalkValues } from '../values/walkValues';

const ring: Zone['ring'] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 0],
];
const zone = (id: string): Zone => ({ id, name: id, softEdge: 0, ring, holes: [] });
const behavior = (id: string, sound: BehaviorSound, points: PointDefinition[] = []): Behavior => ({
  id,
  name: id,
  description: '',
  sound,
  points,
});
const valuesWith = (zones: Record<string, number>, more: Partial<WalkValues> = {}): WalkValues => ({
  position: [0, 0],
  speedMs: null,
  avgSpeedMs: null,
  headingDeg: null,
  zones,
  distances: {},
  bearings: {},
  laps: {},
  weather: null,
  ...more,
});

// A fake audio layer: records each bus's ramps, and runs the timers when the test says so.
function fakeAudio() {
  const buses: { ramps: [number, number][]; disposed: boolean }[] = [];
  let timers: { seconds: number; callback: () => void }[] = [];
  const audio: MixerAudio = {
    createBus() {
      const bus = { ramps: [] as [number, number][], disposed: false };
      buses.push(bus);
      return {
        output: bus as unknown as ZoneOutput,
        rampTo: (level, seconds) => bus.ramps.push([level, seconds]),
        dispose: () => {
          bus.disposed = true;
        },
      };
    },
    after: (seconds, callback) => timers.push({ seconds, callback }),
  };
  const runTimers = () => {
    const due = timers;
    timers = [];
    due.forEach((t) => t.callback());
    return due.map((t) => t.seconds);
  };
  return { audio, buses, runTimers };
}

// A behavior that counts what happens to it.
function counting(id: string) {
  const counts = { started: 0, updates: [] as number[], disposed: 0 };
  const b = behavior(id, () => {
    counts.started++;
    return {
      update: ({ level }) => counts.updates.push(level),
      dispose: () => {
        counts.disposed++;
      },
    };
  });
  return { b, counts };
}

describe('createZoneMixer', () => {
  const zones = [zone('a'), zone('b')];

  it('starts only the playing zones, each at its level', () => {
    const { audio, buses } = fakeAudio();
    const a = counting('a');
    const b = counting('b');
    createZoneMixer(audio, [a.b, b.b]).update(zones, valuesWith({ a: 0.5, b: 0 }));
    expect(a.counts.started).toBe(1);
    expect(b.counts.started).toBe(0);
    expect(buses).toHaveLength(1);
    expect(buses[0].ramps).toEqual([[0.5, LEVEL_RAMP_S]]);
  });

  it('makes a sound once, and updates it on new values', () => {
    const { audio, buses } = fakeAudio();
    const a = counting('a');
    const mixer = createZoneMixer(audio, [a.b]);
    mixer.update([zone('a')], valuesWith({ a: 0.5 }));
    mixer.update([zone('a')], valuesWith({ a: 0.75 }));
    mixer.update([zone('a')], valuesWith({ a: 1 }));
    expect(a.counts.started).toBe(1);
    expect(a.counts.updates).toEqual([0.75, 1]);
    expect(buses).toHaveLength(1);
    expect(buses[0].ramps.at(-1)).toEqual([1, LEVEL_RAMP_S]);
  });

  it('fades a zone the walker left, then disposes it and its bus', () => {
    const { audio, buses, runTimers } = fakeAudio();
    const a = counting('a');
    const mixer = createZoneMixer(audio, [a.b]);
    mixer.update([zone('a')], valuesWith({ a: 1 }));
    mixer.update([zone('a')], valuesWith({ a: 0 }));
    // Another update during the fade doesn't start a second one.
    mixer.update([zone('a')], valuesWith({ a: 0 }));
    expect(buses[0].ramps.at(-1)).toEqual([0, FADE_OUT_S]);
    expect(buses[0].ramps.filter(([level]) => level === 0)).toHaveLength(1);
    expect(a.counts.disposed).toBe(0);
    expect(runTimers()).toEqual([FADE_OUT_S]);
    expect(a.counts.disposed).toBe(1);
    expect(buses[0].disposed).toBe(true);
  });

  it('picks a zone up again if the walker comes back during the fade', () => {
    const { audio, buses, runTimers } = fakeAudio();
    const a = counting('a');
    const mixer = createZoneMixer(audio, [a.b]);
    mixer.update([zone('a')], valuesWith({ a: 1 }));
    mixer.update([zone('a')], valuesWith({ a: 0 }));
    mixer.update([zone('a')], valuesWith({ a: 0.5 }));
    runTimers();
    expect(a.counts.started).toBe(1);
    expect(a.counts.disposed).toBe(0);
    expect(buses[0].disposed).toBe(false);
    expect(buses[0].ramps.at(-1)).toEqual([0.5, LEVEL_RAMP_S]);
  });

  it('a stale fade timer does nothing after leaving, returning and leaving again', () => {
    const { audio, runTimers } = fakeAudio();
    const a = counting('a');
    const mixer = createZoneMixer(audio, [a.b]);
    mixer.update([zone('a')], valuesWith({ a: 1 }));
    mixer.update([zone('a')], valuesWith({ a: 0 }));
    mixer.update([zone('a')], valuesWith({ a: 1 }));
    mixer.update([zone('a')], valuesWith({ a: 0 }));
    runTimers();
    expect(a.counts.disposed).toBe(1);
  });

  it('starts a new sound after a zone was fully disposed', () => {
    const { audio, buses, runTimers } = fakeAudio();
    const a = counting('a');
    const mixer = createZoneMixer(audio, [a.b]);
    mixer.update([zone('a')], valuesWith({ a: 1 }));
    mixer.update([zone('a')], valuesWith({ a: 0 }));
    runTimers();
    mixer.update([zone('a')], valuesWith({ a: 1 }));
    expect(a.counts.started).toBe(2);
    expect(buses).toHaveLength(2);
  });

  it('skips a behavior that throws, returns junk or is missing, plays the rest, and warns once', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { audio, buses } = fakeAudio();
    const a = counting('a');
    const broken = [zone('a'), zone('t'), zone('n'), zone('m')];
    const mixer = createZoneMixer(audio, [
      a.b,
      behavior('t', () => {
        throw new Error('boom');
      }),
      behavior('n', (() => 42) as unknown as BehaviorSound),
    ]);
    const values = valuesWith({ a: 1, t: 1, n: 1, m: 1 });
    mixer.update(broken, values);
    mixer.update(broken, values);
    expect(a.counts.started).toBe(1);
    expect(warn).toHaveBeenCalledTimes(3);
    // The failed zones' buses don't stay connected.
    expect(buses.filter((b) => !b.disposed)).toHaveLength(1);
    warn.mockRestore();
  });

  it('keeps a zone playing when its update throws', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { audio, buses } = fakeAudio();
    const b = behavior('a', () => ({
      update: () => {
        throw new Error('boom');
      },
      dispose: () => {},
    }));
    const mixer = createZoneMixer(audio, [b]);
    mixer.update([zone('a')], valuesWith({ a: 1 }));
    mixer.update([zone('a')], valuesWith({ a: 0.5 }));
    expect(buses[0].disposed).toBe(false);
    expect(buses[0].ramps.at(-1)).toEqual([0.5, LEVEL_RAMP_S]);
    warn.mockRestore();
  });

  it('stop disposes every running zone, and a late fade timer does nothing', () => {
    const { audio, buses, runTimers } = fakeAudio();
    const a = counting('a');
    const b = counting('b');
    const mixer = createZoneMixer(audio, [a.b, b.b]);
    mixer.update(zones, valuesWith({ a: 1, b: 1 }));
    mixer.update(zones, valuesWith({ a: 0, b: 1 }));
    mixer.stop();
    runTimers();
    expect(a.counts.disposed).toBe(1);
    expect(b.counts.disposed).toBe(1);
    expect(buses.every((bus) => bus.disposed)).toBe(true);
  });

  describe('setBehaviors (saving a zone in the preview)', () => {
    it('crossfades a playing zone to its new code, and disposes the old version after', () => {
      const { audio, buses, runTimers } = fakeAudio();
      const v1 = counting('a');
      const v2 = counting('a');
      const mixer = createZoneMixer(audio, [v1.b]);
      mixer.update([zone('a')], valuesWith({ a: 0.5 }));
      mixer.setBehaviors([v2.b]);
      expect(v2.counts.started).toBe(1);
      expect(buses[0].ramps.at(-1)).toEqual([0, LEVEL_RAMP_S]);
      expect(buses[1].ramps.at(-1)).toEqual([0.5, LEVEL_RAMP_S]);
      expect(v1.counts.disposed).toBe(0);
      runTimers();
      expect(v1.counts.disposed).toBe(1);
      expect(buses[0].disposed).toBe(true);
      expect(v2.counts.disposed).toBe(0);
    });

    it('leaves a zone whose code did not change alone', () => {
      const { audio, buses } = fakeAudio();
      const a = counting('a');
      const b1 = counting('b');
      const b2 = counting('b');
      const mixer = createZoneMixer(audio, [a.b, b1.b]);
      mixer.update(zones, valuesWith({ a: 1, b: 1 }));
      mixer.setBehaviors([a.b, b2.b]);
      expect(a.counts.started).toBe(1);
      expect(a.counts.disposed).toBe(0);
      expect(buses).toHaveLength(3);
    });

    it('keeps the old version playing when the new code throws, and reports it', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { audio, buses, runTimers } = fakeAudio();
      const onError = jest.fn();
      const v1 = counting('a');
      const boom = new Error('boom');
      const mixer = createZoneMixer(audio, [v1.b], { onError });
      mixer.update([zone('a')], valuesWith({ a: 1 }));
      mixer.setBehaviors([
        behavior('a', () => {
          throw boom;
        }),
      ]);
      runTimers();
      expect(onError).toHaveBeenCalledWith('a', boom);
      expect(v1.counts.disposed).toBe(0);
      expect(buses[0].disposed).toBe(false);
      expect(buses[1].disposed).toBe(true);
      // The next save that works takes over.
      const v3 = counting('a');
      mixer.setBehaviors([v3.b]);
      runTimers();
      expect(v3.counts.started).toBe(1);
      expect(v1.counts.disposed).toBe(1);
      warn.mockRestore();
    });

    it('gives a zone that failed to start another try', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { audio } = fakeAudio();
      const mixer = createZoneMixer(audio, [
        behavior('a', () => {
          throw new Error('boom');
        }),
      ]);
      mixer.update([zone('a')], valuesWith({ a: 1 }));
      const fixed = counting('a');
      mixer.setBehaviors([fixed.b]);
      expect(fixed.counts.started).toBe(1);
      warn.mockRestore();
    });

    it('does not bring old code back for a zone that was fading out', () => {
      const { audio, runTimers } = fakeAudio();
      const v1 = counting('a');
      const v2 = counting('a');
      const mixer = createZoneMixer(audio, [v1.b]);
      mixer.update([zone('a')], valuesWith({ a: 1 }));
      mixer.update([zone('a')], valuesWith({ a: 0 }));
      mixer.setBehaviors([v2.b]);
      expect(v1.counts.disposed).toBe(1);
      runTimers();
      expect(v1.counts.disposed).toBe(1);
      mixer.update([zone('a')], valuesWith({ a: 1 }));
      expect(v2.counts.started).toBe(1);
    });

    it('stop during a crossfade disposes both versions once', () => {
      const { audio, runTimers } = fakeAudio();
      const v1 = counting('a');
      const v2 = counting('a');
      const mixer = createZoneMixer(audio, [v1.b]);
      mixer.update([zone('a')], valuesWith({ a: 1 }));
      mixer.setBehaviors([v2.b]);
      mixer.stop();
      runTimers();
      expect(v1.counts.disposed).toBe(1);
      expect(v2.counts.disposed).toBe(1);
    });
  });

  it('gives every playing behavior the points of all playing zones, live', () => {
    const { audio } = fakeAudio();
    const seen: Record<string, unknown> = {};
    const spy =
      (id: string): BehaviorSound =>
      ({ points }) => ((seen[id] = points), { dispose: () => {} });
    const withPoints = [
      behavior('a', spy('a'), [
        { id: 'near', name: 'Near', kind: 'distance' },
        { id: 'track', name: 'Track', kind: 'lap' },
      ]),
      behavior('b', spy('b'), [{ id: 'gate', name: 'Gate', kind: 'distance' }]),
      behavior('c', spy('c'), [{ id: 'far', name: 'Far', kind: 'distance' }]),
    ];
    const values = valuesWith(
      { a: 1, b: 0.5, c: 0 },
      {
        distances: { near: 12, track: 40, far: 7 },
        bearings: { near: 90, track: 180, far: 0 },
        laps: { track: { laps: 2, progress: 0.5, counting: true } },
      },
    );
    createZoneMixer(audio, withPoints).update([zone('a'), zone('b'), zone('c')], values);
    const expected = {
      near: { id: 'near', name: 'Near', zone: 'a', kind: 'distance', distance: 12, bearing: 90, laps: null },
      track: {
        id: 'track',
        name: 'Track',
        zone: 'a',
        kind: 'lap',
        distance: 40,
        bearing: 180,
        laps: { laps: 2, progress: 0.5, counting: true },
      },
      // Not placed: no distance yet. Zone c isn't playing, so its point is left out.
      gate: { id: 'gate', name: 'Gate', zone: 'b', kind: 'distance', distance: null, bearing: null, laps: null },
    };
    expect(seen).toEqual({ a: expected, b: expected });
  });

  it('starts, updates and disposes every registered zone, with and without its points', () => {
    const { audio } = fakeAudio();
    for (const b of BEHAVIORS) {
      const points: Record<string, PointValue> = {};
      for (const p of b.points ?? []) {
        points[p.id] = {
          id: p.id,
          name: p.name,
          zone: b.id,
          kind: p.kind,
          distance: 10,
          bearing: 45,
          laps: p.kind === 'lap' ? { laps: 3, progress: 0.2, counting: true } : null,
        };
      }
      for (const pts of [{}, points]) {
        const context: BehaviorContext = {
          level: 0.5,
          zone: zone(b.id),
          points: pts,
          walk: valuesWith({ [b.id]: 0.5 }),
        };
        const sound = b.sound(context, audio.createBus().output);
        expect(() => sound.update?.(context)).not.toThrow();
        expect(() => sound.dispose()).not.toThrow();
      }
    }
  });
});
