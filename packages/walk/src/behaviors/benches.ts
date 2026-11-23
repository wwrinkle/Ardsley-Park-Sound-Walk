import { silent } from './silent';
import type { Behavior } from './types';

// Silent while it is ported to Tone.js. The Strudel version: git show 0a643a3:packages/walk/src/behaviors/benches.ts
const benches: Behavior = {
  id: 'benches',
  name: 'Benches',
  description:
    'The corner between the tennis courts and the park edge, along Jefferson and Central Avenues. A bed of noise under sparse FM bells, whose scale follows the temperature (no bells until the weather arrives).',
  sound: silent,
};

export default benches;
