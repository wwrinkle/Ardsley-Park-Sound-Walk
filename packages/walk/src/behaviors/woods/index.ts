import { silent } from '../../music/silent';
import type { Behavior } from '../types';

const woods: Behavior = {
  id: 'woods',
  name: 'Woods',
  description:
    "From the park's edge on Meyer Avenue across the walking track, to its inner edge. Darkest Point marks the " +
    'darkest spot in the woods. Silent for now.',
  points: [{ id: 'darkest-point', name: 'Darkest Point', kind: 'distance' }],
  sound: silent,
};

export default woods;
