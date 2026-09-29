import { silence } from '@strudel/core';
import type { Behavior } from './types';

const playground: Behavior = {
  id: 'playground',
  name: 'Playground',
  description: 'The playground. Silent for now.',
  sound: () => silence,
};

export default playground;
