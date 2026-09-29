import { silence } from '@strudel/core';
import type { Behavior } from './types';

const hockeyRink: Behavior = {
  id: 'hockey-rink',
  name: 'Hockey rink',
  description: 'The hockey rink. Silent for now.',
  sound: () => silence,
};

export default hockeyRink;
