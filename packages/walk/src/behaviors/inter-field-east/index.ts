import { createFieldBed } from '../../noise/field';
import type { Behavior } from '../types';

// The fields' noise bed, quieter out here between them.
const FIELD_BED_VOLUME = 0.5;

const interFieldEast: Behavior = {
  id: 'inter-field-east',
  name: 'Inter-Field East',
  description:
    'The open ground inside the walking track on the east side, between the track and the baseball and soccer ' +
    'fields, overlapping none of them. The same bed of low-passed white noise as the fields, at half its volume.',
  sound: (_context, output) => createFieldBed(output, FIELD_BED_VOLUME),
};

export default interFieldEast;
