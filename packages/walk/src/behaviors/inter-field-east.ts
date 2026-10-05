import { silence } from '@strudel/core';
import type { Behavior } from './types';

const interFieldEast: Behavior = {
  id: 'inter-field-east',
  name: 'Inter-Field East',
  description:
    'The open ground inside the walking track on the east side, between the track and the baseball and soccer ' +
    'fields, overlapping none of them. Silent for now.',
  sound: () => silence,
};

export default interFieldEast;
