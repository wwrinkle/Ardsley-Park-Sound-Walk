import { silence } from '@strudel/core';
import type { Behavior } from './types';

const woods: Behavior = {
  id: 'woods',
  name: 'Woods',
  description:
    "From the park's edge on Meyer Avenue to the walking path. Darkest Point marks the darkest spot in the woods. " +
    'Silent for now.',
  points: [{ id: 'darkest-point', name: 'Darkest Point', kind: 'distance' }],
  sound: () => silence,
};

export default woods;
