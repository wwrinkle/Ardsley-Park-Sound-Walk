import { silence } from '@strudel/core';
import type { Behavior } from './types';

const basketballCourt: Behavior = {
  id: 'basketball-court',
  name: 'Basketball court',
  description: 'The basketball court. Silent for now.',
  sound: () => silence,
};

export default basketballCourt;
