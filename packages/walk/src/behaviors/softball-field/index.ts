import { silent } from '../../music/silent';
import type { Behavior } from '../types';

const softballField: Behavior = {
  id: 'softball-field',
  name: 'Softball field',
  description: 'The softball field, inside the walking track. Silent for now.',
  sound: silent,
};

export default softballField;
