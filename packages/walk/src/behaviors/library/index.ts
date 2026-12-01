import { createBrownBed } from '../../noise/brownBed';
import type { Behavior } from '../types';
import createVoices from './voices';

const library: Behavior = {
  id: 'library',
  name: 'Library',
  description:
    'The south corner of the park, at Maple and Jefferson, up to the playground. Library Box is in the middle of the ' +
    'path circle. Silent for now.',
  points: [{ id: 'library-box', name: 'Library Box', kind: 'distance' }],
  sound: (context, output) => {
    const bed = createBrownBed(output);
    const voices = createVoices(output);
    return {
      dispose: () => {
        bed.dispose();
        voices.dispose();
      },
    };
  },
};

export default library;
