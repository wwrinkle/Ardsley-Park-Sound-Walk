import * as Tone from 'tone';
import type { Precipitation, PrecipitationType } from '@ardsley-park-sound-walk/core';
import { createBrownBed } from '../../noise/brownBed';
import { scaleMidi } from '../../music/scale';
import { getTempIndex } from '../../music/weather';
import type { Behavior } from '../types';
import type { WalkValues } from '../../values/walkValues';
import createBells from './voices';

// The roots climb a whole-tone scale from F2, from coldest to hottest.
const ROOTS = ['f2', 'g2', 'a2', 'b2', 'c#3', 'd#3'];
// Each root's scale by precipitation: snow, dry, rain.
const MODES = ['harmonic major', 'major', 'harmonic minor'];
const SCALES: readonly (readonly string[])[] = ROOTS.map((root) => MODES.map((mode) => `${root}:${mode}`));
// Temperatures (°C) split into 10-degree slots between these: below -5, -5 to 5, ..., 25 to 35, 35 and up.
const MIN_TEMP_C = -5;
const MAX_TEMP_C = 35;

// Every scale is played from its degree -3, a fourth below the tonic, up an octave: from the major scale, mixolydian.
const LOWEST_DEGREE = -3;
const DEGREES = 7;

// Wind from still to MAX_WIND_MS and up gives a tempo from MIN_BPM to MAX_BPM. A beat is a chance of a bell.
const MIN_BPM = 60;
const MAX_BPM = 200;
const MAX_WIND_MS = 12;
// From dry air to saturated, the chance a beat plays a bell rather than staying silent.
const MIN_NOTE_CHANCE = 0.05;
const MAX_NOTE_CHANCE = 0.3;
// Until the wind or humidity is known, the middle of each.
const DEFAULT_WIND_MS = MAX_WIND_MS / 2;
const DEFAULT_HUMIDITY_PERCENT = 50;

const FROZEN: readonly PrecipitationType[] = ['snow', 'snow-grains', 'ice-pellets', 'hail'];

// -1 for snow (or anything frozen), 0 for dry, 1 for rain (drizzle, freezing rain, anything else that falls).
function precipitationSign(precipitation: Precipitation | null): -1 | 0 | 1 {
  if (!precipitation) return 0;
  return FROZEN.includes(precipitation.type) ? -1 : 1;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

type Settings = { scale: string | null; beatS: number; noteChance: number };

// What the weather sets: the scale (null until the temperature arrives, and no bells till then), the beat and the
// chance of a bell on each.
function settings(walk: WalkValues): Settings {
  const weather = walk.weather;
  const temperatureC = weather?.temperatureC;
  const scale =
    typeof temperatureC === 'number'
      ? SCALES[getTempIndex(temperatureC, ROOTS.length, MIN_TEMP_C, MAX_TEMP_C)][
          precipitationSign(weather?.precipitation ?? null) + 1
        ]
      : null;
  const wind = clamp01((weather?.windSpeedMs ?? DEFAULT_WIND_MS) / MAX_WIND_MS);
  // Whole BPMs, so the beat only changes when the wind does by enough to hear.
  const bpm = Math.round(MIN_BPM + wind * (MAX_BPM - MIN_BPM));
  const humidity = clamp01((weather?.humidityPercent ?? DEFAULT_HUMIDITY_PERCENT) / 100);
  const noteChance = MIN_NOTE_CHANCE + humidity * (MAX_NOTE_CHANCE - MIN_NOTE_CHANCE);
  return { scale, beatS: 60 / bpm, noteChance };
}

const shade: Behavior = {
  id: 'shade',
  name: 'Shade',
  description:
    "From the library's northeast side along the park's southeast edge, out to the basketball court and hockey " +
    'rink, and past the rink up to the woods and across the walking track, to its inner edge. Its west corner keeps ' +
    "5 m clear of the footpath from the library's circle. A brown noise bed and FM bells (Benches plays the same), " +
    'all set by the weather: the temperature picks a root (a whole-tone climb from F2), precipitation its scale (snow harmonic major, dry ' +
    'major, rain harmonic minor), played from degree -3; the wind sets the tempo (60 to 200 BPM) and the humidity ' +
    'how many beats ring rather than rest. No bells until the weather arrives.',
  sound: (context, output) => {
    const bed = createBrownBed(output);
    const bells = createBells(output);
    let current = settings(context.walk);
    const loop = new Tone.Loop((time) => {
      if (!current.scale || Math.random() >= current.noteChance) return;
      const degree = LOWEST_DEGREE + Math.floor(Math.random() * DEGREES);
      bells.play(scaleMidi(current.scale, degree), time, Math.random() < 0.5 ? 0 : 1);
    }, current.beatS).start(0);
    return {
      update: ({ walk }) => {
        const next = settings(walk);
        if (next.beatS !== current.beatS) loop.interval = next.beatS;
        current = next;
      },
      dispose: () => {
        loop.dispose();
        bells.dispose();
        bed.dispose();
      },
    };
  },
};

export default shade;
