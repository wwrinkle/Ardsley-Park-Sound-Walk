import { silence } from '@strudel/core';
import type { Behavior } from './types';

const baseballField: Behavior = {
  id: 'baseball-field',
  name: 'Baseball field',
  description: 'The baseball field, inside the walking track. Silent for now.',
  sound: () => silence,
};

export default baseballField;
