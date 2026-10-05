import { silence } from '@strudel/core';
import type { Behavior } from './types';

const interFieldWest: Behavior = {
  id: 'inter-field-west',
  name: 'Inter-Field West',
  description:
    'The open ground inside the walking track on the west side, between the track and the baseball and soccer ' +
    'fields, overlapping none of them. Silent for now.',
  sound: () => silence,
};

export default interFieldWest;
