import { silence } from '@strudel/core';
import type { Behavior } from './types';

const tennisCourts: Behavior = {
  id: 'tennis-courts',
  name: 'Tennis courts',
  description: 'Both tennis courts, as one zone. Silent for now.',
  sound: () => silence,
};

export default tennisCourts;
