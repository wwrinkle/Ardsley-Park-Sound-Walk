import { createFieldBed } from '../../noise/field';
import type { Behavior } from '../types';

const basketballCourt: Behavior = {
  id: 'basketball-court',
  name: 'Basketball court',
  description: 'The basketball court. A bed of low-passed white noise, its level and pan swaying with the bar.',
  sound: (_context, output) => createFieldBed(output),
};

export default basketballCourt;
