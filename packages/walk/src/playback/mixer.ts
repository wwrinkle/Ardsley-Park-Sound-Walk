// The walk's mix: every playing zone runs its behavior on its own gain, which follows the zone's level. A zone's sound
// is made once, when the walker enters it, and told about new values after that (ZoneSound.update), so a GPS fix never
// rebuilds a synth. Leaving a zone fades it out and then disposes it; coming back during the fade picks it up again.
//
// The audio itself is behind MixerAudio (toneAudio.ts in the apps, a fake in the tests). No runtime import of the
// behaviors: the zone preview swaps them as their files are saved (setBehaviors).
import type { Zone } from '@ardsley-park-sound-walk/core';
import type { Behavior, BehaviorContext, BehaviorSound, PointValue, ZoneOutput, ZoneSound } from '../behaviors/types';
import type { WalkValues } from '../values/walkValues';

// How fast a zone's gain follows its level (and crossfades to a new version of its code), and how long it takes to
// fade out after the walker leaves.
export const LEVEL_RAMP_S = 0.2;
export const FADE_OUT_S = 1;

export type ZoneBus = {
  output: ZoneOutput;
  rampTo(level: number, seconds: number): void;
  dispose(): void;
};

export type MixerAudio = {
  // A new gain at 0, connected to the speakers.
  createBus(): ZoneBus;
  // Calls `callback` after `seconds` on the audio clock, which keeps running with the screen locked.
  after(seconds: number, callback: () => void): void;
};

export type ZoneMixerOptions = {
  // Called with what a zone's code threw, as well as the console warning.
  onError?: (zoneId: string, error: unknown) => void;
};

export type ZoneMixer = {
  update(zones: Zone[], values: WalkValues): void;
  // New versions of the behaviors: a playing zone whose code changed crossfades to it, in time with the transport. If
  // the new code throws, the old version keeps playing.
  setBehaviors(behaviors: readonly Behavior[]): void;
  // Disposes every running zone at once.
  stop(): void;
};

type RunningZone = {
  bus: ZoneBus;
  sound: ZoneSound;
  // The code it's running, to tell when a new version arrives.
  source: BehaviorSound;
  // Set while it fades out; the timer that matches it disposes the zone.
  leaving: object | null;
};

export function createZoneMixer(
  audio: MixerAudio,
  initialBehaviors: readonly Behavior[],
  options: ZoneMixerOptions = {},
): ZoneMixer {
  let behaviors = initialBehaviors;
  let last: { zones: Zone[]; values: WalkValues } | null = null;
  const running = new Map<string, RunningZone>();
  // Old versions fading out after a code change.
  const retiring = new Set<{ id: string; zone: RunningZone }>();
  // Zones that failed to start: not tried again on every fix, only after the walker leaves and comes back.
  const broken = new Set<string>();

  const report = (id: string, what: string, err: unknown) => {
    console.warn(`[walk] zone ${id}: ${what}`, err);
    options.onError?.(id, err);
  };

  const release = (id: string, zone: RunningZone) => {
    try {
      zone.sound.dispose();
    } catch (err) {
      report(id, 'dispose threw', err);
    }
    zone.bus.dispose();
  };

  const dispose = (id: string, zone: RunningZone) => {
    running.delete(id);
    release(id, zone);
  };

  // A new running zone, or null (reported) if its code throws.
  const start = (behavior: Behavior, context: BehaviorContext): RunningZone | null => {
    const bus = audio.createBus();
    try {
      const sound = behavior.sound(context, bus.output);
      if (typeof sound?.dispose !== 'function') throw new Error(`returned ${String(sound)}, not a zone sound`);
      return { bus, sound, source: behavior.sound, leaving: null };
    } catch (err) {
      // One broken behavior shouldn't silence the rest of the walk.
      report(behavior.id, 'failed to start', err);
      bus.dispose();
      return null;
    }
  };

  const contextsFor = (zones: Zone[], values: WalkValues) => {
    const playing = zones.filter((zone) => (values.zones[zone.id] ?? 0) > 0);
    const points = activePoints(playing, values, behaviors);
    return new Map<string, BehaviorContext>(
      playing.map((zone) => [zone.id, { level: values.zones[zone.id], zone, points, walk: values }]),
    );
  };

  const update = (zones: Zone[], values: WalkValues) => {
    last = { zones, values };
    const contexts = contextsFor(zones, values);

    for (const [id, context] of contexts) {
      if (broken.has(id)) continue;
      let current = running.get(id);
      if (current) {
        current.leaving = null;
        try {
          current.sound.update?.(context);
        } catch (err) {
          report(id, 'update threw', err);
        }
      } else {
        const behavior = behaviors.find((b) => b.id === id);
        if (!behavior) {
          report(id, 'no behavior registered', new Error('no behavior registered'));
          broken.add(id);
          continue;
        }
        current = start(behavior, context) ?? undefined;
        if (!current) {
          broken.add(id);
          continue;
        }
        running.set(id, current);
      }
      current.bus.rampTo(context.level, LEVEL_RAMP_S);
    }

    for (const [id, zone] of running) {
      if (contexts.has(id) || zone.leaving) continue;
      const leaving = {};
      zone.leaving = leaving;
      zone.bus.rampTo(0, FADE_OUT_S);
      audio.after(FADE_OUT_S, () => {
        if (zone.leaving === leaving && running.get(id) === zone) dispose(id, zone);
      });
    }

    for (const id of broken) if (!contexts.has(id)) broken.delete(id);
  };

  return {
    update,
    setBehaviors(next) {
      behaviors = next;
      // Zones that failed get another try with the new code.
      broken.clear();
      if (!last) return;
      const contexts = contextsFor(last.zones, last.values);
      for (const [id, zone] of [...running]) {
        const behavior = next.find((b) => b.id === id);
        if (behavior?.sound === zone.source) continue;
        // On its way out anyway: gone now, so coming back during the fade can't revive the old code.
        if (zone.leaving) {
          dispose(id, zone);
          continue;
        }
        const context = contexts.get(id);
        if (!behavior || !context) continue;
        const replacement = start(behavior, context);
        if (!replacement) continue;
        running.set(id, replacement);
        zone.bus.rampTo(0, LEVEL_RAMP_S);
        const old = { id, zone };
        retiring.add(old);
        audio.after(LEVEL_RAMP_S, () => {
          if (retiring.delete(old)) release(id, zone);
        });
      }
      // Fades the new versions in, and starts any zone that had failed.
      update(last.zones, last.values);
    },
    stop() {
      for (const [id, zone] of [...running]) dispose(id, zone);
      for (const old of retiring) release(old.id, old.zone);
      retiring.clear();
      broken.clear();
      last = null;
    },
  };
}

// The points of the playing zones, with their values, by id: what every playing behavior gets.
export function activePoints(
  playing: Zone[],
  values: WalkValues,
  behaviors: readonly Behavior[],
): Record<string, PointValue> {
  const points: Record<string, PointValue> = {};
  for (const zone of playing) {
    for (const p of behaviors.find((b) => b.id === zone.id)?.points ?? []) {
      points[p.id] = {
        id: p.id,
        name: p.name,
        zone: zone.id,
        kind: p.kind,
        distance: values.distances[p.id] ?? null,
        bearing: values.bearings[p.id] ?? null,
        laps: p.kind === 'lap' ? (values.laps[p.id] ?? null) : null,
      };
    }
  }
  return points;
}
