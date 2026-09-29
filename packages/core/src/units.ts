// Display units. Everything is stored and calculated in metric (meters, °C, m/s); these only format values for
// display, all in one system: metric (m, km, °C, km/h) or US (ft, mi, °F, mph).
export type UnitSystem = 'metric' | 'us';

const FEET_PER_METER = 3.28084;
const METERS_PER_MILE = 1609.344;

// Countries that use US customary units day to day.
const US_REGIONS = ['US', 'LR', 'MM'];

// The system for a locale such as "en-US". Anything but the US regions is metric.
export function unitSystemForLocale(locale: string | undefined): UnitSystem {
  const region = locale?.match(/[-_]([A-Z]{2})\b/)?.[1];
  return region && US_REGIONS.includes(region) ? 'us' : 'metric';
}

// "45 m" / "1.2 km", or "150 ft" / "0.4 mi". Miles start at a tenth of a mile (528 ft).
export function formatDistance(meters: number, system: UnitSystem): string {
  if (system === 'metric') return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
  const feet = meters * FEET_PER_METER;
  return feet < 528 ? `${Math.round(feet)} ft` : `${(meters / METERS_PER_MILE).toFixed(1)} mi`;
}

export function formatTemperature(celsius: number, system: UnitSystem): string {
  return system === 'metric' ? `${celsius.toFixed(1)}°C` : `${((celsius * 9) / 5 + 32).toFixed(1)}°F`;
}

// The quantities the metadata panel lets the user type in display units.
export type Quantity = 'temperature' | 'speed';

export function unitLabel(quantity: Quantity, system: UnitSystem): string {
  if (quantity === 'temperature') return system === 'metric' ? '°C' : '°F';
  return system === 'metric' ? 'km/h' : 'mph';
}

// From metric (°C, m/s) to the display unit.
export function toDisplayUnits(quantity: Quantity, value: number, system: UnitSystem): number {
  if (quantity === 'temperature') return system === 'metric' ? value : (value * 9) / 5 + 32;
  return system === 'metric' ? value * 3.6 : (value * 3600) / METERS_PER_MILE;
}

// From the display unit back to metric.
export function fromDisplayUnits(quantity: Quantity, value: number, system: UnitSystem): number {
  if (quantity === 'temperature') return system === 'metric' ? value : ((value - 32) * 5) / 9;
  return system === 'metric' ? value / 3.6 : (value * METERS_PER_MILE) / 3600;
}

export function formatSpeed(metersPerSecond: number, system: UnitSystem): string {
  return system === 'metric'
    ? `${(metersPerSecond * 3.6).toFixed(1)} km/h`
    : `${((metersPerSecond * 3600) / METERS_PER_MILE).toFixed(1)} mph`;
}
