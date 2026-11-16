/// <reference path="./strudel.d.ts" />
import { miniAllStrings } from '@strudel/mini';
import { distanceMeters, type DistancePoint, type LngLat, type Zone } from '@sound-walk/core';
import type { Behavior } from './behaviors';
import type { WalkValues } from './values';
import { closeness, farthestCornerMeters, zoneDebugPattern, zoneDebugSummary, type ZoneDebug } from './zoneDebug';

// initStrudel() does this in the apps: plain strings parse as mini-notation.
miniAllStrings();

// A square about 85 m on a side, in the park.
const [x, y] = [-75.15, 40.126];
const square: LngLat[] = [
  [x, y],
  [x + 0.001, y],
  [x + 0.001, y + 0.00077],
  [x, y + 0.00077],
  [x, y],
];
const zone = (id: string): Zone => ({ id, name: id, softEdge: 0, ring: square, holes: [] });
const behavior = (id: string): Behavior => ({ id, name: id, description: '', sound: () => null as never });
const point = (id: string, zoneId: string, lap = false): DistancePoint => ({
  id,
  name: id,
  zone: zoneId,
  laps: lap ? ({} as DistancePoint['laps']) : null,
  position: [x, y],
});

const zones = [zone('woods'), zone('walking-track'), zone('inter-field-east')];
const behaviors = zones.map((z) => behavior(z.id));
const debug: ZoneDebug = {
  clips: { lap: [1, 2, 3] },
  points: [point('darkest', 'woods'), point('track-center', 'walking-track', true)],
};
const valuesWith = (more: Partial<WalkValues>): WalkValues => ({
  position: [x, y],
  speedMs: null,
  zones: {},
  distances: {},
  laps: {},
  weather: null,
  ...more,
});

type Event = { begin: number; value: Record<string, unknown> };
const events = (values: WalkValues, from: number, to: number): Event[] =>
  zoneDebugPattern(zones, values, debug, behaviors)
    .queryArc(from, to)
    .filter((hap: { hasOnset: () => boolean }) => hap.hasOnset())
    .map((hap: { whole: { begin: { valueOf: () => number } }; value: Record<string, unknown> }) => ({
      begin: hap.whole.begin.valueOf(),
      value: hap.value,
    }));

describe('zoneDebugPattern', () => {
  it('says each playing zone name every other cycle, at its level, and nothing for the others', () => {
    const said = events(valuesWith({ zones: { woods: 0.5 } }), 0, 6).filter((e) => e.value.s !== 'pink');
    expect(said.map((e) => [e.begin, e.value.s, e.value.gain])).toEqual([
      [0, 'zone_woods', 0.5],
      [2, 'zone_woods', 0.5],
      [4, 'zone_woods', 0.5],
    ]);
  });

  it('starts zones at different times, by their place in the behavior list', () => {
    const said = events(valuesWith({ zones: { woods: 1, 'inter-field-east': 1 } }), 0, 2).filter(
      (e) => e.value.s !== 'pink',
    );
    expect(said.map((e) => [e.begin, e.value.s])).toEqual([
      [0, 'zone_woods'],
      [1, 'zone_inter_field_east'],
    ]);
  });

  it("says the lap point's completed laps between the names, from lap 0", () => {
    const lapsAfter = (laps: number) =>
      events(
        valuesWith({ zones: { 'walking-track': 1 }, laps: { 'track-center': { laps, progress: 0, counting: true } } }),
        0,
        4,
      ).map((e) => [e.begin, e.value.s, e.value.n]);
    expect(events(valuesWith({ zones: { 'walking-track': 1 } }), 0, 2).map((e) => [e.value.s, e.value.n])).toEqual([
      ['zone_walking_track', undefined],
      ['lap', 0],
    ]);
    // Walking track is second in the behavior list, so it starts half a cycle in.
    expect(lapsAfter(1)).toEqual([
      [0.5, 'zone_walking_track', undefined],
      [1.5, 'lap', 1],
      [2.5, 'zone_walking_track', undefined],
      [3.5, 'lap', 1],
    ]);
    // Past the last clip it keeps saying the last one rather than wrapping round to "Lap 0".
    expect(
      lapsAfter(9)
        .filter((e) => e[1] === 'lap')
        .map((e) => e[2]),
    ).toEqual([2, 2]);
  });

  it("plays its distance point's noise, louder nearer the point, only while its zone plays", () => {
    const far = farthestCornerMeters(zones[0], debug.points[0]);
    const noise = (distance: number, level = 1, zone = 'woods') =>
      events(valuesWith({ zones: { [zone]: level }, distances: { darkest: distance } }), 0, 1)
        .filter((e) => e.value.s === 'pink')
        .map((e) => e.value.gain as number);
    expect(noise(0)).toEqual([0.4, 0.4, 0.4, 0.4]);
    expect(noise(far / 2)[0]).toBeCloseTo(0.2);
    expect(noise(far / 2, 0.5)[0]).toBeCloseTo(0.1);
    expect(noise(far)).toEqual([]);
    expect(noise(0, 1, 'inter-field-east')).toEqual([]);
  });
});

describe('farthestCornerMeters / closeness', () => {
  it("measures to the zone's farthest corner", () => {
    expect(farthestCornerMeters(zones[0], debug.points[0])).toBeCloseTo(
      distanceMeters([x, y], [x + 0.001, y + 0.00077]),
    );
  });

  it('is 1 on the point and 0 at the farthest corner and beyond', () => {
    expect(closeness(0, 100)).toBe(1);
    expect(closeness(25, 100)).toBe(0.75);
    expect(closeness(150, 100)).toBe(0);
    expect(closeness(null, 100)).toBe(0);
  });
});

describe('zoneDebugSummary', () => {
  it('lists the playing zones and their lap counts, not the levels', () => {
    const values = valuesWith({
      zones: { woods: 0.3, 'walking-track': 1 },
      laps: { 'track-center': { laps: 2, progress: 0.4, counting: true } },
    });
    expect(zoneDebugSummary(zones, values, debug)).toBe('woods, walking-track | track-center lap 2');
    expect(zoneDebugSummary(zones, valuesWith({}), debug)).toBe('no zone');
  });
});
