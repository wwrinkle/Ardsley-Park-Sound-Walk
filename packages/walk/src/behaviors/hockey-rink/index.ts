import { silent } from '../../music/silent';
import type { Behavior } from '../types';

const hockeyRink: Behavior = {
  id: 'hockey-rink',
  name: 'Hockey rink',
  description: 'The hockey rink. Silent for now.',
  sound: silent,
};

export default hockeyRink;
