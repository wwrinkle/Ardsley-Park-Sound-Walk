import { silent } from './silent';
import type { Behavior } from './types';

// Silent while it is ported to Tone.js. The Strudel version: git show 0a643a3:packages/walk/src/behaviors/tennis-courts.ts
const tennisCourts: Behavior = {
  id: 'tennis-courts',
  name: 'Tennis courts',
  description:
    'Both tennis courts, as one zone. A bed of noise under net and ball lines; above a brisk walk (1.8 m/s average), accordion lines instead.',
  sound: silent,
};

export default tennisCourts;
