// The zone preview's controls (apps/admin/src/preview), as the WalkValues a zone gets on a real walk.
import type { PrecipitationIntensity, PrecipitationType, Weather } from '@ardsley-park-sound-walk/core';
import type { Behavior } from '../behaviors/types';
import type { LapValue, WalkValues } from './walkValues';

export type PreviewControls = {
  speedMs: number;
  // Off: the weather hasn't arrived (or the phone is offline), as a zone must also handle.
  hasWeather: boolean;
  temperatureC: number;
  humidityPercent: number;
  windSpeedMs: number;
  windDirectionDeg: number;
  cloudCoverPercent: number;
  precipitation: PrecipitationType | 'none';
  intensity: PrecipitationIntensity;
  fog: boolean;
  thunder: boolean;
  // By point id; a point not here is at DEFAULT_DISTANCE_M, or 0 laps.
  distances: Record<string, number>;
  // By point id: where it is around the walker, in degrees clockwise from straight ahead (the preview's walker heads
  // north). A point not here is straight ahead.
  bearings: Record<string, number>;
  laps: Record<string, { laps: number; progress: number }>;
};

export const DEFAULT_DISTANCE_M = 20;

export const DEFAULT_CONTROLS: PreviewControls = {
  speedMs: 1.3,
  hasWeather: true,
  temperatureC: 15,
  humidityPercent: 50,
  windSpeedMs: 3,
  windDirectionDeg: 180,
  cloudCoverPercent: 40,
  precipitation: 'none',
  intensity: 'moderate',
  fog: false,
  thunder: false,
  distances: {},
  bearings: {},
  laps: {},
};

function previewWeather(c: PreviewControls): Weather {
  return {
    temperatureC: c.temperatureC,
    feelsLikeC: c.temperatureC,
    humidityPercent: c.humidityPercent,
    windSpeedMs: c.windSpeedMs,
    windGustMs: c.windSpeedMs,
    windDirectionDeg: c.windDirectionDeg,
    cloudCoverPercent: c.cloudCoverPercent,
    fog: c.fog,
    thunder: c.thunder,
    precipitation:
      c.precipitation === 'none'
        ? null
        : {
            type: c.precipitation,
            types: [c.precipitation],
            intensity: c.intensity,
            showers: false,
            thunder: c.thunder,
            mmPerHour: null,
          },
    precipitationSource: c.precipitation === 'none' ? null : 'estimate',
    description: 'Zone preview',
    estimate: null,
    station: null,
  };
}

// `levels`: the previewed zones' levels, by id. Every registered point has a distance, and every lap point a count.
export function previewValues(
  levels: Record<string, number>,
  controls: PreviewControls,
  behaviors: readonly Behavior[],
): WalkValues {
  const distances: Record<string, number> = {};
  const bearings: Record<string, number> = {};
  const laps: Record<string, LapValue> = {};
  for (const point of behaviors.flatMap((b) => b.points ?? [])) {
    distances[point.id] = controls.distances[point.id] ?? DEFAULT_DISTANCE_M;
    bearings[point.id] = controls.bearings[point.id] ?? 0;
    if (point.kind === 'lap') {
      const lap = controls.laps[point.id];
      laps[point.id] = { laps: lap?.laps ?? 0, progress: lap?.progress ?? 0, counting: true };
    }
  }
  return {
    position: null,
    speedMs: controls.speedMs,
    avgSpeedMs: controls.speedMs,
    headingDeg: 0,
    zones: levels,
    distances,
    bearings,
    laps,
    weather: controls.hasWeather ? previewWeather(controls) : null,
  };
}
