import { n, silence, stack, wchooseCycles } from '@strudel/core';
import type { Behavior } from './types';
import benchesNoise from './noise/benches';

const bells = n(wchooseCycles(['0', 3], ['1', 1], ['2', 3], ['3', 1], [silence, 22]))
  .scale('e1:major:pentatonic')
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
    'The corner between the tennis courts and the park edge, along Jefferson and Central Avenues. Silent for now.',
  sound: (arg) => {
    console.log(arg);
    return stack(bells, benchesNoise);
  },
};

export default benches;
