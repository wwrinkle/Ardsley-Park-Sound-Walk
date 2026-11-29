import * as Tone from 'tone';
import { createBrownBed } from '../../noise/brownBed';
import { weightedChoice } from '../../music/choose';
import { scaleMidi } from '../../music/scale';
import { getTempIndex } from '../../music/weather';
import type { Behavior } from '../types';
import { createBells } from './voices';

// From coldest to hottest.
const bellScales = [
  'e1:major:pentatonic',
  'db1:major:pentatonic',
  'g2:major',
  'ab2:major',
  'e1:minor:pentatonic',
  'a2:minor:pentatonic',
  'eb1:chromatic',
];

// What each bar plays: a degree of the scale, or nothing most of the time.
const BELL_STEPS: readonly (readonly [number | null, number])[] = [
  [0, 3],
  [1, 1],
  [2, 3],
  [3, 1],
  [null, 22],
];

// The scale for this temperature, or null until the weather arrives.
function bellScale(temperatureC: number | null | undefined): string | null {
  if (typeof temperatureC !== 'number') return null;
  return bellScales[getTempIndex(temperatureC, bellScales.length)];
}

const benches: Behavior = {
  id: 'benches',
  name: 'Benches',
  description:
    'The corner between the tennis courts and the park edge, along Jefferson and Central Avenues. A bed of noise under sparse FM bells, whose scale follows the temperature (no bells until the weather arrives).',
  sound: (context, output) => {
    const bed = createBrownBed(output);
    const bells = createBells(output);
    let scale = bellScale(context.walk.weather?.temperatureC);
    const loop = new Tone.Loop((time) => {
      if (!scale) return;
      const step = weightedChoice(BELL_STEPS);
      if (step === null) return;
      bells.play(scaleMidi(scale, step), time, Math.random() < 0.5 ? 0 : 1);
    }, '1m').start(0);
    return {
      update: ({ walk }) => {
        scale = bellScale(walk.weather?.temperatureC);
      },
      dispose: () => {
        loop.dispose();
        bells.dispose();
        bed.dispose();
      },
    };
  },
};

export default benches;
