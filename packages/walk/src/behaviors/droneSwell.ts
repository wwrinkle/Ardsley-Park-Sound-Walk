import { note } from '@strudel/core';
import type { BehaviorSound } from './types';

// A slow drone on one root note that swells with the zone level: louder and brighter further in.
const droneSwell: BehaviorSound = ({ level, params }) => {
  const octave = Number(params.octave);
  const gain = Number(params.gain) * level;
  const cutoff = 300 + 1500 * level;
  // The root and the octave above.
  return note(`[${params.root}${octave}, ${params.root}${octave + 1}]`)
    .s('sawtooth')
    .slow(2)
    .attack(1)
    .release(1)
    .cutoff(cutoff)
    .gain(gain)
    .room(0.5);
};

export default droneSwell;
