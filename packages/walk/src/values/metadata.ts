// The rich view's metadata panel (docs/ARCHITECTURE.md, section 5.1), as rows each app's panel UI only has to draw:
// the value (with the session's override), the live value to revert to, whether it's edited, and an input kind. Every
// row is an input; changing one sets an override for the session.
//
// Convertible values (speed, temperature, wind speed) each have their own unit toggle, so one row can show °F while
// another shows km/h. Values are stored in metric; rows hold them in the row's display unit.
import {
  compassPoint,
  fromDisplayUnits,
  toDisplayUnits,
  unitLabel,
  type LngLat,
  type Precipitation,
  type PrecipitationIntensity,
  type PrecipitationType,
  type Quantity,
  type UnitSystem,
} from '@ardsley-park-sound-walk/core';
import type { Walk } from '../hooks/useWalk';

type RowBase = {
  id: string;
  label: string;
  edited: boolean;
  // The live value, formatted ("63.3 °F", "none", "no GPS"), shown with the revert control.
  live: string;
  // False when there is no live value to go back to (the position on web, which has no GPS).
  canRevert: boolean;
  revert: () => void;
};

// Both units on one button; `active` is the one in use.
export type UnitToggle = { options: [string, string]; active: 0 | 1; toggle: () => void };

export type NumberRow = RowBase & {
  kind: 'number';
  // Null when there's no reading.
  value: number | null;
  unit: string;
  units?: UnitToggle;
  decimals: number;
  // A short note on the value ("from SW").
  note?: string;
  set: (value: number) => void;
};

export type PositionRow = RowBase & {
  kind: 'position';
  value: LngLat | null;
  set: (value: LngLat) => void;
};

export type ChoiceRow = RowBase & {
  kind: 'choice';
  value: string | null;
  options: { value: string; label: string }[];
  set: (value: string) => void;
};

export type MetadataRow = NumberRow | PositionRow | ChoiceRow;

type WalkForRows = Pick<Walk, 'values' | 'live' | 'isEdited' | 'setOverride'>;

export type RowUnits = {
  systemFor: (rowId: string) => UnitSystem;
  toggle: (rowId: string) => void;
};

const NONE = 'none';

const PRECIPITATION_TYPES: { value: PrecipitationType; label: string }[] = [
  { value: 'drizzle', label: 'Drizzle' },
  { value: 'rain', label: 'Rain' },
  { value: 'freezing-drizzle', label: 'Freezing drizzle' },
  { value: 'freezing-rain', label: 'Freezing rain' },
  { value: 'snow', label: 'Snow' },
  { value: 'snow-grains', label: 'Snow grains' },
  { value: 'ice-pellets', label: 'Ice pellets' },
  { value: 'hail', label: 'Hail' },
];

const INTENSITIES: { value: PrecipitationIntensity; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'heavy', label: 'Heavy' },
];

export function formatPosition(p: LngLat): string {
  return `${p[1].toFixed(5)}, ${p[0].toFixed(5)}`;
}

function precipitationLabel(p: Precipitation | null | undefined): string {
  if (!p) return 'none';
  const type = PRECIPITATION_TYPES.find((t) => t.value === p.type)?.label.toLowerCase() ?? p.type;
  return `${p.intensity} ${type}`;
}

export function metadataRows(walk: WalkForRows, units: RowUnits): MetadataRow[] {
  const { values, live, isEdited, setOverride } = walk;
  const weather = values.weather;
  const liveWeather = live.weather;

  // A number stored in metric, shown and typed in the row's own unit.
  const quantityRow = (
    id: string,
    label: string,
    key: 'speed' | 'avgSpeed' | 'weather:temperatureC' | 'weather:windSpeedMs',
    quantity: Quantity,
    value: number | null | undefined,
    liveValue: number | null | undefined,
    noLive: string,
  ): NumberRow => {
    const system = units.systemFor(id);
    const unit = unitLabel(quantity, system);
    return {
      id,
      label,
      kind: 'number',
      value: value == null ? null : toDisplayUnits(quantity, value, system),
      unit,
      units: {
        options: [unitLabel(quantity, 'metric'), unitLabel(quantity, 'us')],
        active: system === 'metric' ? 0 : 1,
        toggle: () => units.toggle(id),
      },
      decimals: 1,
      edited: isEdited(key),
      live: liveValue == null ? noLive : `${toDisplayUnits(quantity, liveValue, system).toFixed(1)} ${unit}`,
      canRevert: true,
      revert: () => setOverride(key, undefined),
      set: (v) => setOverride(key, fromDisplayUnits(quantity, v, system)),
    };
  };

  const precipitation = weather?.precipitation ?? null;
  const rows: MetadataRow[] = [
    {
      id: 'position',
      label: 'Position',
      kind: 'position',
      value: values.position,
      edited: isEdited('position'),
      live: live.position ? formatPosition(live.position) : 'no GPS',
      canRevert: live.position !== null,
      revert: () => setOverride('position', undefined),
      set: (p) => setOverride('position', p),
    },
    quantityRow('speed', 'Speed', 'speed', 'speed', values.speedMs, live.speedMs, 'no GPS speed'),
    quantityRow('avgSpeed', 'Average speed', 'avgSpeed', 'speed', values.avgSpeedMs, live.avgSpeedMs, 'no GPS speed'),
    {
      id: 'heading',
      label: 'Heading',
      kind: 'number',
      value: values.headingDeg,
      unit: '°',
      decimals: 0,
      note: values.headingDeg == null ? undefined : compassPoint(values.headingDeg),
      edited: isEdited('heading'),
      live:
        live.headingDeg == null
          ? 'not walking yet'
          : `${Math.round(live.headingDeg)}° ${compassPoint(live.headingDeg)}`,
      canRevert: true,
      revert: () => setOverride('heading', undefined),
      set: (v) => setOverride('heading', ((v % 360) + 360) % 360),
    },
    quantityRow(
      'temperature',
      'Temperature',
      'weather:temperatureC',
      'temperature',
      weather?.temperatureC,
      liveWeather?.temperatureC,
      'no reading',
    ),
    {
      id: 'humidity',
      label: 'Humidity',
      kind: 'number',
      value: weather?.humidityPercent ?? null,
      unit: '%',
      decimals: 0,
      edited: isEdited('weather:humidityPercent'),
      live: liveWeather?.humidityPercent == null ? 'no reading' : `${Math.round(liveWeather.humidityPercent)} %`,
      canRevert: true,
      revert: () => setOverride('weather:humidityPercent', undefined),
      set: (v) => setOverride('weather:humidityPercent', Math.min(100, Math.max(0, v))),
    },
    quantityRow(
      'windSpeed',
      'Wind speed',
      'weather:windSpeedMs',
      'speed',
      weather?.windSpeedMs,
      liveWeather?.windSpeedMs,
      'no reading',
    ),
    {
      id: 'windDirection',
      label: 'Wind from',
      kind: 'number',
      value: weather?.windDirectionDeg ?? null,
      unit: '°',
      decimals: 0,
      note: weather?.windDirectionDeg == null ? undefined : compassPoint(weather.windDirectionDeg),
      edited: isEdited('weather:windDirectionDeg'),
      live:
        liveWeather?.windDirectionDeg == null
          ? liveWeather
            ? 'calm or variable'
            : 'no reading'
          : `${Math.round(liveWeather.windDirectionDeg)}° ${compassPoint(liveWeather.windDirectionDeg)}`,
      canRevert: true,
      revert: () => setOverride('weather:windDirectionDeg', undefined),
      set: (v) => setOverride('weather:windDirectionDeg', ((v % 360) + 360) % 360),
    },
    {
      id: 'precipitation',
      label: 'Precipitation',
      kind: 'choice',
      value: precipitation ? precipitation.type : NONE,
      options: [{ value: NONE, label: 'None' }, ...PRECIPITATION_TYPES],
      edited: isEdited('weather:precipitation'),
      live: liveWeather ? precipitationLabel(liveWeather.precipitation) : 'no reading',
      canRevert: true,
      revert: () => setOverride('weather:precipitation', undefined),
      set: (v) =>
        setOverride(
          'weather:precipitation',
          v === NONE
            ? null
            : {
                type: v as PrecipitationType,
                types: [v as PrecipitationType],
                intensity: precipitation?.intensity ?? 'moderate',
                showers: precipitation?.showers ?? false,
                thunder: precipitation?.thunder ?? false,
                mmPerHour: null,
              },
        ),
    },
  ];
  // Intensity only means something while it's precipitating. It edits the same value as the type.
  if (precipitation) {
    rows.push({
      id: 'intensity',
      label: 'Intensity',
      kind: 'choice',
      value: precipitation.intensity,
      options: INTENSITIES,
      edited: isEdited('weather:precipitation'),
      live: liveWeather ? precipitationLabel(liveWeather.precipitation) : 'no reading',
      canRevert: true,
      revert: () => setOverride('weather:precipitation', undefined),
      set: (v) => setOverride('weather:precipitation', { ...precipitation, intensity: v as PrecipitationIntensity }),
    });
  }
  return rows;
}
