/// <reference path="./strudel.d.ts" />
import { s } from '@strudel/core';
import { miniAllStrings } from '@strudel/mini';
import { LAP_DEFAULTS, type DistancePoint, type Zone } from '@sound-walk/core';
import { BEHAVIORS, type Behavior, type BehaviorSound } from './behaviors';
import { walkPattern, zonePoints } from './playback';
import type { WalkValues } from './values';

// initStrudel() does this in the apps: plain strings parse as mini-notation.
miniAllStrings();

const ring: Zone['ring'] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 0],
];
const zone = (id: string): Zone => ({ id, name: id, softEdge: 0, ring });
const behavior = (id: string, sound: BehaviorSound): Behavior => ({ id, name: id, description: '', sound });
const valuesWith = (zones: Record<string, number>, more: Partial<WalkValues> = {}): WalkValues => ({
  position: [0, 0],
  speedMs: null,
  zones,
  distances: {},
  laps: {},
  weather: null,
  ...more,
});
const point = (id: string, zoneId: string | null, laps = false): DistancePoint => ({
  id,
  name: id,
  zone: zoneId,
  laps: laps ? LAP_DEFAULTS : null,
  position: [0, 0],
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
    expect(firstCycle(walkPattern(zones, [], valuesWith({ a: 0, b: 0, c: 0 }), behaviors))).toEqual([]);
  });

  it('stacks the playing zones only, each at its level', () => {
    const events = firstCycle(walkPattern(zones, [], valuesWith({ a: 1, b: 0.5, c: 0 }), behaviors));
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
    const events = firstCycle(walkPattern(broken, [], valuesWith({ a: 1, t: 1, n: 1, m: 1 }), brokenBehaviors));
    expect(events.filter((e) => e.s === 'bd').length).toBe(2);
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });

  it("gives each behavior its own zone's points, live", () => {
    const points = [point('near', 'a'), point('track', 'a', true), point('other', 'b'), point('global', null)];
    const values = valuesWith(
      { a: 1, b: 0 },
      { distances: { near: 12, track: 40, other: 5, global: 7 }, laps: { track: { laps: 2, progress: 0.5, counting: true } } }
    );
    let seen: unknown;
    walkPattern([zone('a')], points, values, [behavior('a', ({ points: p }) => ((seen = p), kick({ level: 1 } as never)))]);
    expect(seen).toEqual([
      { id: 'near', name: 'near', distance: 12, laps: null },
      { id: 'track', name: 'track', distance: 40, laps: { laps: 2, progress: 0.5, counting: true } },
    ]);
    expect(zonePoints('a', points, valuesWith({}))[0].distance).toBeNull();
  });

  it('plays every registered zone, with and without points', () => {
    for (const b of BEHAVIORS) {
      const z = zone(b.id);
      const points = [
        { id: 'p', name: 'p', distance: 10, laps: null },
        { id: 'l', name: 'l', distance: 30, laps: { laps: 3, progress: 0.2, counting: true } },
      ];
      for (const pts of [[], points]) {
        const events = firstCycle(b.sound({ level: 0.5, zone: z, points: pts, values: valuesWith({ [b.id]: 0.5 }) }));
        expect(events.length).toBeGreaterThan(0);
      }
    }
  });
});
