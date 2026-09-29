import { note, s, stack } from '@strudel/core';
import type { Behavior } from './types';

const GAIN = 0.8;

const fields: Behavior = {
  id: 'fields',
  name: 'Fields',
  description:
    "The walker's audio check: drums and a filtered sawtooth line. Each lap round the track adds a faster hi-hat, up " +
    'to four laps. While Ardsley Park plays too, the line gets brighter near its playground.',
  points: [{ id: 'fields-track', name: 'Track', kind: 'lap', laps: { minRadius: 15 } }],
  sound: ({ level, points }) => {
    const hats = Math.min(points['fields-track']?.laps?.laps ?? 0, 4);
    // Another zone's point: there only while Ardsley Park plays.
    const playground = points.playground?.distance;
    const cutoff = playground == null ? 900 : 900 + 1200 * Math.max(0, 1 - playground / 100);
    return stack(
      s('bd sd [~ bd] sd'),
      note('c3 eb3 g3 bb3').s('sawtooth').cutoff(cutoff).room(0.4),
      ...(hats > 0 ? [s(`hh*${hats * 2}`).gain(0.5)] : [])
    ).gain(GAIN * level);
  },
};

export default fields;
