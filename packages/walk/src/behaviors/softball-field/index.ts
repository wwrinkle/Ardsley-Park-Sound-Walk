import { createFieldBed } from '../../noise/field';
import type { Behavior } from '../types';

const softballField: Behavior = {
  id: 'softball-field',
  name: 'Softball field',
  description:
    'The softball field, inside the walking track. A bed of low-passed white noise, its level and pan swaying with the bar.',
  sound: (_context, output) => createFieldBed(output),
};

export default softballField;
