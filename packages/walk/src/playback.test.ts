/// <reference path="./strudel.d.ts" />
import { s } from '@strudel/core';
import { miniAllStrings } from '@strudel/mini';
import type { Zone } from '@sound-walk/core';
import { BEHAVIOR_SOUNDS, type BehaviorSound } from './behaviors';
import { walkPattern } from './playback';
import type { WalkValues } from './values';

// initStrudel() does this in the apps: plain strings parse as mini-notation.
miniAllStrings();

const ring: Zone['ring'] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 0],
];
const zone = (id: string, behavior: string, params: Zone['params'] = {}): Zone => ({
  id,
  name: id,
  behavior,
  params,
  softEdge: 0,
  ring,
});
const valuesWith = (zones: Record<string, number>): WalkValues => ({
  position: [0, 0],
  speedMs: null,
  zones,
  distances: {},
  laps: {},
  weather: null,
});

// The events of the first cycle, as their values.
const firstCycle = (pattern: StrudelPattern): Record<string, unknown>[] =>
  pattern.queryArc(0, 1).map((hap: { value: Record<string, unknown> }) => hap.value);

describe('walkPattern', () => {
  // Two kicks a cycle, at the zone's level.
  const kick: BehaviorSound = ({ level }) => s('bd bd').gain(level);
  const hat: BehaviorSound = ({ level }) => s('hh*4').gain(level / 2);
  const zones = [zone('a', 'kick'), zone('b', 'hat'), zone('c', 'hat')];
  const sounds: Record<string, BehaviorSound> = { kick, hat };

  it('is silent with no zone playing', () => {
    expect(firstCycle(walkPattern(zones, valuesWith({ a: 0, b: 0, c: 0 }), sounds))).toEqual([]);
  });

  it('stacks the playing zones only, each at its level', () => {
    const events = firstCycle(walkPattern(zones, valuesWith({ a: 1, b: 0.5, c: 0 }), sounds));
    expect(events.filter((e) => e.s === 'bd').map((e) => e.gain)).toEqual([1, 1]);
    expect(events.filter((e) => e.s === 'hh').map((e) => e.gain)).toEqual([0.25, 0.25, 0.25, 0.25]);
  });

  it('skips a behavior that throws, returns a non-pattern or is missing, and plays the rest', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = [zone('a', 'kick'), zone('t', 'throws'), zone('n', 'number'), zone('m', 'missing')];
    const brokenSounds: Record<string, BehaviorSound> = {
      kick,
      throws: () => {
        throw new Error('boom');
      },
      number: (() => 42) as unknown as BehaviorSound,
    };
    const events = firstCycle(walkPattern(broken, valuesWith({ a: 1, t: 1, n: 1, m: 1 }), brokenSounds));
    expect(events.filter((e) => e.s === 'bd').length).toBe(2);
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });

  it('plays every registry behavior with its default params', () => {
    const params = { droneSwell: { root: 'd', octave: 2, gain: 0.6 }, testBeat: { gain: 0.8 } };
    for (const [name, sound] of Object.entries(BEHAVIOR_SOUNDS)) {
      const z = zone('z', name, params[name as keyof typeof params]);
      const events = firstCycle(sound({ level: 0.5, params: z.params, zone: z, values: valuesWith({ z: 0.5 }) }));
      expect(events.length).toBeGreaterThan(0);
    }
  });
});
