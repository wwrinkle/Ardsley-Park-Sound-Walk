import { LAP_DEFAULTS, type DistancePoint } from '@ardsley-park-sound-walk/core';
import { activePointIds, pointLabels } from './pointLabels';
import type { WalkValues } from './walkValues';

const point = (id: string, zone: string | null, laps = false): DistancePoint => ({
  id,
  name: id,
  zone,
  laps: laps ? LAP_DEFAULTS : null,
  position: [0, 0],
});
const POINTS = [point('bench', 'park'), point('gate', 'woods'), point('track', 'field', true), point('far', null)];
const values = (zones: Record<string, number>): WalkValues => ({
  position: [0, 0],
  speedMs: null,
  avgSpeedMs: null,
  headingDeg: null,
  zones,
  distances: { bench: 45.4, gate: 12, track: 30, far: 400 },
  bearings: {},
  laps: { track: { laps: 3, progress: 0.2, counting: true } },
  weather: null,
});

describe('pointLabels', () => {
  it("labels the active distance points' distances and every lap point's laps", () => {
    expect(activePointIds(POINTS, values({ park: 1 }))).toEqual(['bench', 'far']);
    expect(pointLabels(POINTS, values({ park: 1 }), 'metric')).toEqual({
      bench: '45 m',
      track: '3 laps',
      far: '400 m',
    });
  });

  it('uses the units given', () => {
    expect(pointLabels(POINTS, values({ park: 1 }), 'us')).toMatchObject({ bench: '149 ft', far: '0.2 mi' });
  });

  it('says 1 lap, and 0 laps before any', () => {
    const one = { ...values({}), laps: { track: { laps: 1, progress: 0, counting: true } } };
    expect(pointLabels(POINTS, one, 'metric').track).toBe('1 lap');
    expect(pointLabels(POINTS, { ...values({}), laps: {} }, 'metric').track).toBe('0 laps');
  });
});
