import { silence } from '@strudel/core';
import type { Behavior } from './types';

const shade: Behavior = {
  id: 'shade',
  name: 'Shade',
  description:
    "From the library's northeast side along the park's southeast edge, out to the basketball court and hockey " +
    'rink, and past the rink up to the woods and across the walking track, to its inner edge. Its west corner keeps ' +
    "5 m clear of the footpath from the library's circle. Silent for now.",
  sound: () => silence,
};

export default shade;
