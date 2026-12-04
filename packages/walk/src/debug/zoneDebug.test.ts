import { distanceMeters, type DistancePoint, type LngLat, type Zone } from '@ardsley-park-sound-walk/core';
import type { Behavior } from '../behaviors';
import type { WalkValues } from '../values/walkValues';
import {
  closeness,
  farthestCornerMeters,
  zoneDebugEvents,
  zoneDebugSummary,
  type ZoneDebug,
  type ZoneDebugEvent,
} from './zoneDebug';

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
  avgSpeedMs: null,
  headingDeg: null,
  zones: {},
  distances: {},
  bearings: {},
  laps: {},
  weather: null,
  ...more,
});

const eventsOver = (values: WalkValues, steps: number) => {
  const out: (ZoneDebugEvent & { step: number })[] = [];
  for (let step = 0; step < steps; step++) {
    for (const event of zoneDebugEvents(zones, values, debug, step, behaviors)) out.push({ ...event, step });
  }
  return out;
};
const clips = (values: WalkValues, steps: number) =>
  eventsOver(values, steps).flatMap((e) => (e.kind === 'clip' ? [[e.step, e.name, e.index, e.gain]] : []));

describe('zoneDebugEvents', () => {
  it('says each playing zone name every 4 seconds, at its level, and nothing for the others', () => {
    expect(clips(valuesWith({ zones: { woods: 0.5 } }), 24).filter((c) => c[1] !== 'lap')).toEqual([
      [0, 'zone_woods', 0, 0.5],
      [8, 'zone_woods', 0, 0.5],
      [16, 'zone_woods', 0, 0.5],
    ]);
  });

  it('starts zones at different times, by their place in the behavior list', () => {
    expect(clips(valuesWith({ zones: { woods: 1, 'inter-field-east': 1 } }), 8).map((c) => [c[0], c[1]])).toEqual([
      [0, 'zone_woods'],
      [4, 'zone_inter_field_east'],
    ]);
  });

  it("says the lap point's completed laps between the names, and stops at the last clip", () => {
    const after = (laps: number) =>
      valuesWith({ zones: { 'walking-track': 1 }, laps: { 'track-center': { laps, progress: 0, counting: true } } });
    // Walking track is second in the behavior list, so it starts a second in.
    expect(clips(after(1), 16).map((c) => [c[0], c[1], c[2]])).toEqual([
      [2, 'zone_walking_track', 0],
      [6, 'lap', 1],
      [10, 'zone_walking_track', 0],
      [14, 'lap', 1],
    ]);
    expect(
      clips(after(9), 16)
        .filter((c) => c[1] === 'lap')
        .map((c) => c[2]),
    ).toEqual([2, 2]);
  });

  it("plays its distance point's noise, louder nearer the point, only while its zone plays", () => {
    const far = farthestCornerMeters(zones[0], debug.points[0]);
    const noise = (distance: number, level = 1, zone = 'woods') =>
      eventsOver(valuesWith({ zones: { [zone]: level }, distances: { darkest: distance } }), 4).flatMap((e) =>
        e.kind === 'noise' ? [e.gain] : [],
      );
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
