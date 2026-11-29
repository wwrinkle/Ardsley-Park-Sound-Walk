import { silent } from '../../music/silent';
import type { Behavior } from '../types';

const ardsleyPark: Behavior = {
  id: 'ardsley-park',
  name: 'Ardsley Park',
  description:
    'The whole park, less the parking lot and restroom in the west corner. The ground the other zones play over. ' +
    'Silent for now.',
  sound: silent,
};

export default ardsleyPark;
