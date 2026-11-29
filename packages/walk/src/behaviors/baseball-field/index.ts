import { silent } from '../../music/silent';
import type { Behavior } from '../types';

const baseballField: Behavior = {
  id: 'baseball-field',
  name: 'Baseball field',
  description: 'The baseball field, inside the walking track. Silent for now.',
  sound: silent,
};

export default baseballField;
