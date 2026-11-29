import { silent } from '../../music/silent';
import type { Behavior } from '../types';

const soccerField: Behavior = {
  id: 'soccer-field',
  name: 'Soccer field',
  description: 'The soccer field, inside the walking track. Silent for now.',
  sound: silent,
};

export default soccerField;
