import type { Behavior } from '../behaviors/types';
import { DEFAULT_CONTROLS, DEFAULT_DISTANCE_M, previewValues } from './previewValues';

const behaviors: Behavior[] = [
  {
    id: 'a',
    name: 'A',
    description: '',
    sound: () => ({ dispose: () => {} }),
    points: [
      { id: 'near', name: 'Near', kind: 'distance' },
      { id: 'track', name: 'Track', kind: 'lap' },
    ],
  },
];

describe('previewValues', () => {
  it('gives every point a distance and every lap point a count', () => {
    const v = previewValues({ a: 0.5 }, DEFAULT_CONTROLS, behaviors);
    expect(v.zones).toEqual({ a: 0.5 });
    expect(v.distances).toEqual({ near: DEFAULT_DISTANCE_M, track: DEFAULT_DISTANCE_M });
    expect(v.laps).toEqual({ track: { laps: 0, progress: 0, counting: true } });
  });

  it('uses the controls', () => {
    const v = previewValues(
      {},
      {
        ...DEFAULT_CONTROLS,
        speedMs: 2.2,
        temperatureC: -3,
        precipitation: 'snow',
        intensity: 'heavy',
        distances: { near: 4 },
        laps: { track: { laps: 3, progress: 0.25 } },
      },
      behaviors,
    );
    expect([v.speedMs, v.avgSpeedMs]).toEqual([2.2, 2.2]);
    expect(v.weather?.temperatureC).toBe(-3);
    expect(v.weather?.precipitation).toMatchObject({ type: 'snow', types: ['snow'], intensity: 'heavy' });
    expect(v.distances.near).toBe(4);
    expect(v.laps.track).toEqual({ laps: 3, progress: 0.25, counting: true });
  });

  it('has no precipitation when dry, and no weather when it has not arrived', () => {
    expect(previewValues({}, DEFAULT_CONTROLS, behaviors).weather?.precipitation).toBeNull();
    expect(previewValues({}, { ...DEFAULT_CONTROLS, hasWeather: false }, behaviors).weather).toBeNull();
  });
});
