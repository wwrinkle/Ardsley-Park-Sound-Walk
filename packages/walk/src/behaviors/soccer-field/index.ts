import { createFieldBed } from '../../noise/field';
import type { Behavior } from '../types';

const soccerField: Behavior = {
  id: 'soccer-field',
  name: 'Soccer field',
  description:
    'The soccer field, inside the walking track. A bed of low-passed white noise, its level and pan swaying with the bar.',
  sound: (_context, output) => createFieldBed(output),
};

export default soccerField;
