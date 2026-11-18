import { n, rand, sine, stack, s, arrange } from '@strudel/core';
import playgroundNoise from './noise/playground';
import type { Behavior } from './types';
import { mini } from '@strudel/mini';

const melodyPattern = n(
  mini('[0?0.55 0?0.1]*4').add(rand.range(sine.range(-3, -10).slow(4), sine.range(3, 10)).slow(4)),
).scale('g4:pentatonic');
const melody = stack(melodyPattern.sound('celesta').gain(0.1), melodyPattern.sound('percussive_organ').gain(0.8))
  .clip(1)
  .postgain(0.5)
  .room(0.4);
const bass = n('<[0 [1 3]] [2 2@2 4] 3 [~@3 4]>')
  .scale('g1:major')
  .sound('marimba, electric_bass_finger')
  .lpf(350)
  .clip(0.9)
  .postgain(0.4)
  .room(0.3);
const hats1 = s('[akaimpc60_hh?0.25@3 akaimpc60_hh*2]').room(0.2).lpf(sine.range(1500, 4000).slow(4));
const hats2 = s('[~ akaimpc60_oh]*2').room(0.3).lpf(900).gain(0.4);

const playground: Behavior = {
  id: 'playground',
  name: 'Playground',
  description:
    'The playground. A bed of filtered noise under a 24-cycle arrangement in G: marimba and bass alone, then hi-hats, ' +
    'then a celesta and organ melody, then open hats.',
  sound: () =>
    stack(
      playgroundNoise,
      arrange(
        [4, bass],
        [4, stack(bass, hats1)],
        [4, stack(bass, hats1, melody)],
        [8, stack(bass, hats1, melody, hats2)],
        [4, stack(bass, hats1, melody)],
        [4, stack(bass, hats1)],
        [4, hats1],
      ).fast(1.2),
    ),
};

export default playground;
