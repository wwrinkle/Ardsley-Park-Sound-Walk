import { s, sine } from '@strudel/core';

const benchesNoise = s('brown*16')
  .gain(sine.slow(4).range(0.1, 0.6))
  .attack(3)
  .release(3)
  .decay(1)
  .sustain(0.5)
  .clip(2);

export default benchesNoise;
