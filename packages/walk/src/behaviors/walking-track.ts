import { silence } from '@strudel/core';
import type { Behavior } from './types';

const walkingTrack: Behavior = {
  id: 'walking-track',
  name: 'Walking track',
  description:
    'The walking path round the baseball, softball and soccer fields: a ring following the path, with the fields cut ' +
    'out as a hole. The track center counts laps. Silent for now.',
  points: [{ id: 'track-center', name: 'Track center', kind: 'lap' }],
  sound: () => silence,
};

export default walkingTrack;
