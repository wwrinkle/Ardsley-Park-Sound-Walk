import type { DistancePoint, Precipitation, Weather, Zone } from '@sound-walk/core';
import { applyOverrides, isEdited, liveValues, valueAt, withOverride, type Overrides } from './walkValues';

const zone = (id: string): Zone => ({ id, name: id, softEdge: 0, ring: [], holes: [] });
const point = (id: string, laps = false): DistancePoint => ({
  id,
  name: id,
  zone: null,
  laps: laps ? { minRadius: 15, maxRadius: null, direction: 'either', reset: 'never' } : null,
  position: [0, 0],
});

const PARK = zone('park');
const FIELDS = zone('fields');
const SWING = point('swing');
const TRACK = point('track', true);

const WEATHER: Weather = {
  temperatureC: 18,
  feelsLikeC: 18,
  humidityPercent: 90,
  windSpeedMs: 2,
  windGustMs: 5,
  windDirectionDeg: 180,
  cloudCoverPercent: 100,
  fog: false,
  thunder: false,
  precipitation: null,
  precipitationSource: 'station',
  description: 'Overcast',
  estimate: { time: '2026-09-29T01:45' },
  station: { id: 'KPNE', name: 'Northeast Philadelphia Airport', observedAt: '2026-09-29T00:54:00+00:00' },
};

const RAIN: Precipitation = {
  type: 'rain',
  types: ['rain'],
  intensity: 'light',
  showers: false,
  thunder: false,
  mmPerHour: 1,
};

const live = liveValues({
  position: [-75.15, 40.126],
  speedMs: 1.4,
  avgSpeedMs: 1.2,
  headingDeg: 90,
  zones: [PARK, FIELDS],
  levels: [{ zone: PARK, level: 0.5 }],
  distances: [
    { point: SWING, meters: 12, bearingDeg: 45 },
    { point: TRACK, meters: 30, bearingDeg: 200 },
  ],
  points: [SWING, TRACK],
  laps: [{ point: TRACK, laps: 2, progress: 0.25, counting: true }],
  weather: WEATHER,
});

describe('liveValues', () => {
  it('has every zone, 0 outside', () => {
    expect(live.zones).toEqual({ park: 0.5, fields: 0 });
  });

  it('has the distances and only lap points in laps', () => {
    expect(live.distances).toEqual({ swing: 12, track: 30 });
    expect(live.bearings).toEqual({ swing: 45, track: 200 });
    expect(valueAt(live, 'heading')).toBe(90);
    expect(live.laps).toEqual({ track: { laps: 2, progress: 0.25, counting: true } });
  });

  it('starts lap points at 0 before the first position', () => {
    const before = liveValues({
      position: null,
      speedMs: null,
      avgSpeedMs: null,
      headingDeg: null,
      zones: [PARK],
      levels: [],
      distances: [],
      points: [SWING, TRACK],
      laps: [],
      weather: null,
    });
    expect(before.laps).toEqual({ track: { laps: 0, progress: 0, counting: false } });
    expect(before.distances).toEqual({});
  });
});

describe('valueAt', () => {
  it('reads each kind of key', () => {
    expect(valueAt(live, 'position')).toEqual([-75.15, 40.126]);
    expect(valueAt(live, 'speed')).toBe(1.4);
    expect(valueAt(live, 'avgSpeed')).toBe(1.2);
    expect(valueAt(live, 'zone:park')).toBe(0.5);
    expect(valueAt(live, 'distance:swing')).toBe(12);
    expect(valueAt(live, 'laps:track')).toBe(2);
    expect(valueAt(live, 'lapProgress:track')).toBe(0.25);
    expect(valueAt(live, 'weather:temperatureC')).toBe(18);
    expect(valueAt(live, 'weather:precipitation')).toBeNull();
  });

  it('is undefined where there is no value', () => {
    expect(valueAt(live, 'zone:nowhere')).toBeUndefined();
    expect(valueAt(live, 'laps:swing')).toBeUndefined();
    expect(valueAt({ ...live, weather: null }, 'weather:fog')).toBeUndefined();
  });
});

describe('applyOverrides', () => {
  it('returns the live values unchanged without overrides', () => {
    expect(applyOverrides(live, {})).toBe(live);
  });

  it('replaces overridden values and leaves the live ones alone', () => {
    const overrides: Overrides = {
      'zone:fields': 1,
      'distance:swing': 3,
      'laps:track': 5,
      'weather:precipitation': RAIN,
    };
    const values = applyOverrides(live, overrides);
    expect(values.zones).toEqual({ park: 0.5, fields: 1 });
    expect(values.distances).toEqual({ swing: 3, track: 30 });
    expect(values.laps.track).toEqual({ laps: 5, progress: 0.25, counting: true });
    expect(values.weather?.precipitation).toEqual(RAIN);
    expect(values.weather?.temperatureC).toBe(18);
    expect(live.zones.fields).toBe(0);
    expect(live.weather?.precipitation).toBeNull();
  });

  it('overrides the position and speeds', () => {
    const values = applyOverrides(live, { position: [-75.16, 40.13], speed: 0, avgSpeed: 2.5 });
    expect(values.position).toEqual([-75.16, 40.13]);
    expect(values.speedMs).toBe(0);
    expect(values.avgSpeedMs).toBe(2.5);
    expect(live.position).toEqual([-75.15, 40.126]);
  });

  it('can override a value to null (dry)', () => {
    const raining = { ...live, weather: { ...WEATHER, precipitation: RAIN } };
    expect(applyOverrides(raining, { 'weather:precipitation': null }).weather?.precipitation).toBeNull();
  });

  it('applies weather overrides without a live reading', () => {
    const values = applyOverrides({ ...live, weather: null }, { 'weather:fog': true });
    expect(values.weather?.fog).toBe(true);
    expect(values.weather?.temperatureC).toBeNull();
  });

  it('gives an overridden lap point with no count yet the defaults', () => {
    const values = applyOverrides({ ...live, laps: {} }, { 'lapProgress:track': 0.5 });
    expect(values.laps.track).toEqual({ laps: 0, progress: 0.5, counting: false });
  });
});

describe('withOverride and isEdited', () => {
  it('sets, marks and reverts a value', () => {
    const set = withOverride({}, 'zone:park', 0);
    expect(isEdited(set, 'zone:park')).toBe(true);
    expect(isEdited(set, 'zone:fields')).toBe(false);
    const reverted = withOverride(set, 'zone:park', undefined);
    expect(isEdited(reverted, 'zone:park')).toBe(false);
    expect(isEdited(set, 'zone:park')).toBe(true);
  });

  it('counts a null override as edited', () => {
    expect(isEdited(withOverride({}, 'weather:precipitation', null), 'weather:precipitation')).toBe(true);
  });
});
