import { distanceMeters, type DistancePoint, type LngLat, type Zone } from '@sound-walk/core';
import type { Behavior } from './behaviors';
import type { WalkValues } from './values';
import { closeness, farthestCornerMeters, zoneDebugSummary, type ZoneDebug } from './zoneDebug';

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
  zones: {},
  distances: {},
  laps: {},
  weather: null,
  ...more,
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
