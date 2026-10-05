import { silence } from '@strudel/core';
import type { Behavior } from './types';

const aroundPlayground: Behavior = {
  id: 'around-playground',
  name: 'Around Playground',
  description:
    'The open ground around the playground, between the benches, the walking track, the basketball court, Shade and ' +
    'the library, overlapping none of them. Silent for now.',
  sound: () => silence,
};

export default aroundPlayground;
