import { s, sine } from '@strudel/core';

const playgroundNoise = s('white')
  .slow(4)
  .attack(2)
  .sustain(1)
  .release(2)
  .gain(sine.range(0.15, 0.05).slow(2.5))
  .lpf(sine.range(700, 1000).slow(1.5));

export default playgroundNoise;
