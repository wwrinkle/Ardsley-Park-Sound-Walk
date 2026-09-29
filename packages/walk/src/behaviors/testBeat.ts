import { note, s, stack } from '@strudel/core';
import type { BehaviorSound } from './types';

// The walker's audio check: drums and a filtered sawtooth line.
const testBeat: BehaviorSound = ({ level, params }) =>
  stack(s('bd sd [~ bd] sd'), note('c3 eb3 g3 bb3').s('sawtooth').cutoff(900).room(0.4)).gain(Number(params.gain) * level);

export default testBeat;
