import { n, silence, stack, wchooseCycles } from '@strudel/core';
import type { Behavior } from './types';
import benchesNoise from './noise/benches';
import { getTempIndex } from './utils/weather';

const bellScales = [
  'e1:major:pentatonic',
  'db1:major:pentatonic',
  'g2:major',
  'ab2:major',
  'e1:minor:pentatonic',
  'a2:minor:pentatonic',
  'eb1:chromatic',
];

const bells = (bellScale: string) =>
  n(wchooseCycles(['0', 3], ['1', 1], ['2', 3], ['3', 1], [silence, 22]))
    .scale(bellScale)
    .s('sine')
    .fm(5.5)
    .fmh('3.95 | 4')
    .fmdecay(2)
    .fmsustain(0.1)
    .decay(4)
    .sustain(0)
    .room(0.8)
    .roomsize(3)
    .release(4)
    .lpf(100);

const benches: Behavior = {
  id: 'benches',
  name: 'Benches',
  description:
    'The corner between the tennis courts and the park edge, along Jefferson and Central Avenues. A bed of noise under sparse FM bells, whose scale follows the temperature (no bells until the weather arrives).',
  sound: (context) => {
    const parts = [benchesNoise];
    if (typeof context.walk.weather?.temperatureC === 'number') {
      const tempIndex = getTempIndex(context.walk.weather?.temperatureC, bellScales.length);
      parts.push(bells(bellScales[tempIndex]));
    }
    return stack(...parts);
  },
};

export default benches;
