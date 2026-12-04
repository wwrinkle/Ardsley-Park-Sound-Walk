import type { UnitSystem, Weather } from '@ardsley-park-sound-walk/core';
import { metadataRows, type ChoiceRow, type MetadataRow, type NumberRow, type PositionRow } from './metadata';
import { applyOverrides, isEdited, withOverride, type Overrides, type WalkValues } from './walkValues';

const WEATHER: Weather = {
  temperatureC: 20,
  feelsLikeC: 20,
  humidityPercent: 80,
  windSpeedMs: 5,
  windGustMs: 8,
  windDirectionDeg: 225,
  cloudCoverPercent: 50,
  fog: false,
  thunder: false,
  precipitation: null,
  precipitationSource: 'estimate',
  description: 'Partly cloudy',
  estimate: { time: '2026-09-29T12:00' },
  station: null,
};

const LIVE: WalkValues = {
  position: [-75.15, 40.126],
  speedMs: 1.5,
  avgSpeedMs: 1.3,
  headingDeg: null,
  zones: {},
  distances: {},
  bearings: {},
  laps: {},
  weather: WEATHER,
};

// A walk held in a plain variable, so a row's set/revert can be followed by fresh rows.
function harness(live: WalkValues = LIVE, start: Overrides = {}) {
  let overrides = start;
  const units: Record<string, UnitSystem> = {};
  const rows = () =>
    metadataRows(
      {
        values: applyOverrides(live, overrides),
        live,
        isEdited: (key) => isEdited(overrides, key),
        setOverride: (key, value) => {
          overrides = withOverride(overrides, key, value);
        },
      },
      {
        systemFor: (id) => units[id] ?? 'metric',
        toggle: (id) => {
          units[id] = (units[id] ?? 'metric') === 'metric' ? 'us' : 'metric';
        },
      },
    );
  const row = <T extends MetadataRow>(id: string) => rows().find((r) => r.id === id) as T;
  return { rows, row, overrides: () => overrides };
}

test('the panel has the position, speed, average speed, temperature, humidity, wind and precipitation', () => {
  expect(
    harness()
      .rows()
      .map((r) => r.id),
  ).toEqual([
    'position',
    'speed',
    'avgSpeed',
    'heading',
    'temperature',
    'humidity',
    'windSpeed',
    'windDirection',
    'precipitation',
  ]);
});

test('an edited value is marked, set in metric, and reverts to live', () => {
  const h = harness();
  const temperature = h.row<NumberRow>('temperature');
  expect(temperature).toMatchObject({ value: 20, unit: '°C', edited: false, live: '20.0 °C' });
  temperature.set(30);
  expect(h.overrides()['weather:temperatureC']).toBe(30);
  expect(h.row<NumberRow>('temperature')).toMatchObject({ value: 30, edited: true, live: '20.0 °C' });
  h.row('temperature').revert();
  expect(h.row<NumberRow>('temperature')).toMatchObject({ value: 20, edited: false });
});

test('each row switches its own units, and typed values are converted back', () => {
  const h = harness();
  h.row<NumberRow>('temperature').units!.toggle();
  const temperature = h.row<NumberRow>('temperature');
  expect(temperature.unit).toBe('°F');
  expect(temperature.units).toMatchObject({ options: ['°C', '°F'], active: 1 });
  expect(temperature.value).toBeCloseTo(68);
  expect(h.row<NumberRow>('windSpeed').unit).toBe('km/h');
  temperature.set(212);
  expect(h.overrides()['weather:temperatureC']).toBeCloseTo(100);

  h.row<NumberRow>('speed').units!.toggle();
  h.row<NumberRow>('speed').set(1);
  expect(h.overrides().speed).toBeCloseTo(0.44704);
});

test('wind direction wraps and names the compass point', () => {
  const h = harness();
  expect(h.row<NumberRow>('windDirection')).toMatchObject({ value: 225, note: 'SW' });
  h.row<NumberRow>('windDirection').set(-90);
  expect(h.overrides()['weather:windDirectionDeg']).toBe(270);
});

test('choosing a precipitation type makes it precipitate, with an intensity row', () => {
  const h = harness();
  expect(h.row<ChoiceRow>('precipitation')).toMatchObject({ value: 'none', live: 'none' });
  expect(h.row('intensity')).toBeUndefined();
  h.row<ChoiceRow>('precipitation').set('snow');
  expect(h.row<ChoiceRow>('precipitation')).toMatchObject({ value: 'snow', edited: true });
  h.row<ChoiceRow>('intensity').set('heavy');
  expect(h.overrides()['weather:precipitation']).toMatchObject({ type: 'snow', intensity: 'heavy' });
  h.row<ChoiceRow>('precipitation').set('none');
  expect(h.overrides()['weather:precipitation']).toBeNull();
  expect(h.row<ChoiceRow>('precipitation').edited).toBe(true);
});

test('the position can be reverted only when there is GPS', () => {
  const h = harness();
  h.row<PositionRow>('position').set([-75.16, 40.13]);
  expect(h.row<PositionRow>('position')).toMatchObject({ value: [-75.16, 40.13], edited: true, canRevert: true });

  const web = harness({ ...LIVE, position: null, speedMs: null }, { position: [-75.16, 40.13] });
  expect(web.row<PositionRow>('position')).toMatchObject({ edited: true, canRevert: false, live: 'no GPS' });
  expect(web.row<NumberRow>('speed')).toMatchObject({ value: null, live: 'no GPS speed' });
});

test('weather can be set with no live reading', () => {
  const h = harness({ ...LIVE, weather: null });
  expect(h.row<NumberRow>('temperature')).toMatchObject({ value: null, live: 'no reading' });
  h.row<NumberRow>('temperature').set(5);
  expect(h.row<NumberRow>('temperature').value).toBe(5);
});

test('humidity is a whole percentage, kept between 0 and 100', () => {
  const h = harness();
  expect(h.row<NumberRow>('humidity')).toMatchObject({ value: 80, unit: '%', decimals: 0, live: '80 %' });
  h.row<NumberRow>('humidity').set(120);
  expect(h.overrides()['weather:humidityPercent']).toBe(100);
  h.row<NumberRow>('humidity').set(-5);
  expect(h.row<NumberRow>('humidity')).toMatchObject({ value: 0, edited: true, live: '80 %' });
  h.row('humidity').revert();
  expect(h.row<NumberRow>('humidity')).toMatchObject({ value: 80, edited: false });
});
