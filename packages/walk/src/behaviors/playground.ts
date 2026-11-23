import { silent } from './silent';
import type { Behavior } from './types';

// Silent while it is ported to Tone.js. The Strudel version: git show 0a643a3:packages/walk/src/behaviors/playground.ts
const playground: Behavior = {
  id: 'playground',
  name: 'Playground',
  description:
    'The playground. A bed of filtered noise under a 24-cycle arrangement in G: marimba and bass alone, then hi-hats, ' +
    'then a celesta and organ melody, then open hats.',
  sound: silent,
};

export default playground;
