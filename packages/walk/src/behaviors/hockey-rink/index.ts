import { createFieldBed } from '../../noise/field';
import type { Behavior } from '../types';

const hockeyRink: Behavior = {
  id: 'hockey-rink',
  name: 'Hockey rink',
  description: 'The hockey rink. A bed of low-passed white noise, its level and pan swaying with the bar.',
  sound: (_context, output) => createFieldBed(output),
};

export default hockeyRink;
