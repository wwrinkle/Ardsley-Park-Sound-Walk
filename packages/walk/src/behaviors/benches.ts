import { silence } from '@strudel/core';
import type { Behavior } from './types';

const benches: Behavior = {
  id: 'benches',
  name: 'Benches',
  description:
    'The corner between the tennis courts and the park edge, along Jefferson and Central Avenues. Silent for now.',
  sound: () => silence,
};

export default benches;
