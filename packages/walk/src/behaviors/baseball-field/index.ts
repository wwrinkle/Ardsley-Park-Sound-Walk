import { createFieldBed } from '../../noise/field';
import type { Behavior } from '../types';

const baseballField: Behavior = {
  id: 'baseball-field',
  name: 'Baseball field',
  description:
    'The baseball field, inside the walking track. A bed of low-passed white noise, its level and pan swaying with the bar.',
  sound: (_context, output) => createFieldBed(output),
};

export default baseballField;
