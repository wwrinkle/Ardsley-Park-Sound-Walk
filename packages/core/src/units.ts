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

export function formatSpeed(metersPerSecond: number, system: UnitSystem): string {
  return system === 'metric'
    ? `${(metersPerSecond * 3.6).toFixed(1)} km/h`
    : `${((metersPerSecond * 3600) / METERS_PER_MILE).toFixed(1)} mph`;
}
