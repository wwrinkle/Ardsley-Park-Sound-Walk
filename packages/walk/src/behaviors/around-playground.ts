import { silent } from './silent';
import type { Behavior } from './types';

// Silent while it is ported to Tone.js. The Strudel version: git show 0a643a3:packages/walk/src/behaviors/around-playground.ts
const aroundPlayground: Behavior = {
  id: 'around-playground',
  name: 'Around Playground',
  description:
    'The open ground around the playground, between the benches, the walking track, the basketball court, Shade and ' +
    "the library, overlapping none of them. The playground's bed of filtered noise, without its music.",
  sound: silent,
};

export default aroundPlayground;
