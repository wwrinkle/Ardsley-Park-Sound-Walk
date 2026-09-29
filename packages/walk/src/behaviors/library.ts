import { silence } from '@strudel/core';
import type { Behavior } from './types';

const library: Behavior = {
  id: 'library',
  name: 'Library',
  description:
    'The south corner of the park, at Maple and Jefferson, up to the playground. Library Box is in the middle of the ' +
    'path circle. Silent for now.',
  points: [{ id: 'library-box', name: 'Library Box', kind: 'distance' }],
  sound: () => silence,
};

export default library;
