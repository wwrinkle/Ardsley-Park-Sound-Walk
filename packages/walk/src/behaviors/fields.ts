import { note, s, stack } from '@strudel/core';
import type { Behavior } from './types';

const GAIN = 0.8;

const fields: Behavior = {
  id: 'fields',
  name: 'Fields',
  description:
    "The walker's audio check: drums and a filtered sawtooth line. Each lap round one of its lap points adds a " +
    'faster hi-hat, up to four laps.',
  sound: ({ level, points }) => {
    const laps = Math.max(0, ...points.map((p) => p.laps?.laps ?? 0));
    const hats = Math.min(laps, 4);
    return stack(
      s('bd sd [~ bd] sd'),
      note('c3 eb3 g3 bb3').s('sawtooth').cutoff(900).room(0.4),
      ...(hats > 0 ? [s(`hh*${hats * 2}`).gain(0.5)] : [])
    ).gain(GAIN * level);
  },
};

export default fields;
