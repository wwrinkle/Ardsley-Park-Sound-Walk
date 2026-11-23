import { createPlaygroundNoise } from './noise/playground';
import type { Behavior } from './types';

const aroundPlayground: Behavior = {
  id: 'around-playground',
  name: 'Around Playground',
  description:
    'The open ground around the playground, between the benches, the walking track, the basketball court, Shade and ' +
    "the library, overlapping none of them. The playground's bed of filtered noise, without its music.",
  sound: (_context, output) => createPlaygroundNoise(output),
};

export default aroundPlayground;
