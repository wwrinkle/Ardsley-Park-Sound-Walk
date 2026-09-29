import { silence } from '@strudel/core';
import type { Behavior } from './types';

const softballField: Behavior = {
  id: 'softball-field',
  name: 'Softball field',
  description: 'The softball field, inside the walking track. Silent for now.',
  sound: () => silence,
};

export default softballField;
