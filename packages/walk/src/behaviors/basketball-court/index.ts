import { silent } from '../../music/silent';
import type { Behavior } from '../types';

const basketballCourt: Behavior = {
  id: 'basketball-court',
  name: 'Basketball court',
  description: 'The basketball court. Silent for now.',
  sound: silent,
};

export default basketballCourt;
