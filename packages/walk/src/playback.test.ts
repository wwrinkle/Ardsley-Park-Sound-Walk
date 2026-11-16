/// <reference path="./strudel.d.ts" />
import { isPattern, s } from '@strudel/core';
import { miniAllStrings } from '@strudel/mini';
import type { Zone } from '@sound-walk/core';
import { BEHAVIORS, type Behavior, type BehaviorSound, type PointDefinition, type PointValue } from './behaviors';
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
  zones,
  distances: {},
  laps: {},
  weather: null,
  ...more,
});

// The events of the first cycle, as their values.
const firstCycle = (pattern: StrudelPattern): Record<string, unknown>[] =>
  pattern.queryArc(0, 1).map((hap: { value: Record<string, unknown> }) => hap.value);

describe('walkPattern', () => {
  // Two kicks a cycle, at the zone's level.
  const kick: BehaviorSound = ({ level }) => s('bd bd').gain(level);
  const hat: BehaviorSound = ({ level }) => s('hh*4').gain(level / 2);
  const zones = [zone('a'), zone('b'), zone('c')];
  const behaviors = [behavior('a', kick), behavior('b', hat), behavior('c', hat)];

  it('is silent with no zone playing', () => {
    expect(firstCycle(walkPattern(zones, valuesWith({ a: 0, b: 0, c: 0 }), behaviors))).toEqual([]);
  });

  it('stacks the playing zones only, each at its level', () => {
    const events = firstCycle(walkPattern(zones, valuesWith({ a: 1, b: 0.5, c: 0 }), behaviors));
    expect(events.filter((e) => e.s === 'bd').map((e) => e.gain)).toEqual([1, 1]);
    expect(events.filter((e) => e.s === 'hh').map((e) => e.gain)).toEqual([0.25, 0.25, 0.25, 0.25]);
  });

  it('skips a behavior that throws, returns a non-pattern or is missing, and plays the rest', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = [zone('a'), zone('t'), zone('n'), zone('m')];
    const brokenBehaviors = [
      behavior('a', kick),
      behavior('t', () => {
        throw new Error('boom');
      }),
      behavior('n', (() => 42) as unknown as BehaviorSound),
    ];
    const events = firstCycle(walkPattern(broken, valuesWith({ a: 1, t: 1, n: 1, m: 1 }), brokenBehaviors));
    expect(events.filter((e) => e.s === 'bd').length).toBe(2);
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });

  it('gives every playing behavior the points of all playing zones, live', () => {
    const seen: Record<string, unknown> = {};
    const spy =
      (id: string): BehaviorSound =>
      ({ points }) => ((seen[id] = points), s('bd'));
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
      { distances: { near: 12, track: 40, far: 7 }, laps: { track: { laps: 2, progress: 0.5, counting: true } } },
    );
    walkPattern(zones, values, withPoints);
    const expected = {
      near: { id: 'near', name: 'Near', zone: 'a', kind: 'distance', distance: 12, laps: null },
      track: {
        id: 'track',
        name: 'Track',
        zone: 'a',
        kind: 'lap',
        distance: 40,
        laps: { laps: 2, progress: 0.5, counting: true },
      },
      // Not placed: no distance yet. Zone c isn't playing, so its point is left out.
      gate: { id: 'gate', name: 'Gate', zone: 'b', kind: 'distance', distance: null, laps: null },
    };
    expect(seen).toEqual({ a: expected, b: expected });
  });

  // Silent zones are fine (they all are for now): each must return a pattern, with or without its points placed.
  it('gets a pattern from every registered zone, with and without its points', () => {
    for (const b of BEHAVIORS) {
      const points: Record<string, PointValue> = {};
      for (const p of b.points ?? []) {
        points[p.id] = {
          id: p.id,
          name: p.name,
          zone: b.id,
          kind: p.kind,
          distance: 10,
          laps: p.kind === 'lap' ? { laps: 3, progress: 0.2, counting: true } : null,
        };
      }
      for (const pts of [{}, points]) {
        const pattern = b.sound({ level: 0.5, zone: zone(b.id), points: pts, values: valuesWith({ [b.id]: 0.5 }) });
        expect(isPattern(pattern)).toBe(true);
        expect(() => firstCycle(pattern)).not.toThrow();
      }
    }
  });
});
