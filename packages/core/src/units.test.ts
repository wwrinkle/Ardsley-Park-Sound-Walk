import {
  formatDistance,
  formatSpeed,
  formatTemperature,
  fromDisplayUnits,
  toDisplayUnits,
  unitLabel,
  unitSystemForLocale,
} from './units';

test('distances switch to km or miles past the short range', () => {
  expect([0, 45.4, 999, 1000, 1234].map((m) => formatDistance(m, 'metric'))).toEqual([
    '0 m',
    '45 m',
    '999 m',
    '1.0 km',
    '1.2 km',
  ]);
  expect([0, 45.72, 160, 161, 1609.344].map((m) => formatDistance(m, 'us'))).toEqual([
    '0 ft',
    '150 ft',
    '525 ft',
    '0.1 mi',
    '1.0 mi',
  ]);
});

test('temperatures', () => {
  expect(formatTemperature(17.7, 'metric')).toBe('17.7°C');
  expect(formatTemperature(17.7, 'us')).toBe('63.9°F');
  expect(formatTemperature(-40, 'us')).toBe('-40.0°F');
});

test('speeds', () => {
  expect(formatSpeed(1, 'metric')).toBe('3.6 km/h');
  expect(formatSpeed(1, 'us')).toBe('2.2 mph');
});

test('display unit conversions round-trip', () => {
  expect(toDisplayUnits('temperature', 100, 'us')).toBeCloseTo(212);
  expect(toDisplayUnits('temperature', 20, 'metric')).toBe(20);
  expect(toDisplayUnits('speed', 10, 'metric')).toBeCloseTo(36);
  expect(toDisplayUnits('speed', 1609.344 / 3600, 'us')).toBeCloseTo(1);
  for (const quantity of ['temperature', 'speed'] as const) {
    for (const system of ['metric', 'us'] as const) {
      expect(fromDisplayUnits(quantity, toDisplayUnits(quantity, 12.3, system), system)).toBeCloseTo(12.3);
    }
  }
  expect([unitLabel('temperature', 'us'), unitLabel('speed', 'metric')]).toEqual(['°F', 'km/h']);
});

test('the unit system follows the locale region', () => {
  expect(['en-US', 'es_US', 'en-GB', 'fr-FR', 'en', undefined].map(unitSystemForLocale)).toEqual([
    'us',
    'us',
    'metric',
    'metric',
    'metric',
    'metric',
  ]);
});
