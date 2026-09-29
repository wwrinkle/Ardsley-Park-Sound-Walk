import { silence } from '@strudel/core';
import type { Behavior } from './types';

const woods: Behavior = {
  id: 'woods',
  name: 'Woods',
  description:
    "From the park's edge on Meyer Avenue to the walking path. Meyer east edge marks the park's easternmost point on " +
    'Meyer Avenue. Silent for now.',
  points: [{ id: 'meyer-east-edge', name: 'Meyer east edge', kind: 'distance' }],
  sound: () => silence,
};

export default woods;
