import { note } from '@strudel/core';
import type { Behavior } from './types';

const ROOT = 'd';
const OCTAVE = 2;
const GAIN = 0.6;

// Brighter the closer the walker is to the nearest of the zone's distance points, over this many meters.
const NEAR_METERS = 80;

const ardsleyPark: Behavior = {
  id: 'ardsley-park',
  name: 'Ardsley Park',
  description:
    'A slow drone on D that swells with the zone level, louder and brighter further in. It opens up near its ' +
    'closest distance point.',
  sound: ({ level, points }) => {
    const distances = points.map((p) => p.distance).filter((d): d is number => d !== null);
    const near = distances.length > 0 ? Math.max(0, 1 - Math.min(...distances) / NEAR_METERS) : 0;
    const cutoff = 300 + 1500 * level + 2000 * near;
    // The root and the octave above.
    return note(`[${ROOT}${OCTAVE}, ${ROOT}${OCTAVE + 1}]`)
      .s('sawtooth')
      .slow(2)
      .attack(1)
      .release(1)
      .cutoff(cutoff)
      .gain(GAIN * level)
      .room(0.5);
  },
};

export default ardsleyPark;
