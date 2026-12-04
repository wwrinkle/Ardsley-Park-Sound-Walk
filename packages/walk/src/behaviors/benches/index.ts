import type { Behavior } from '../types';
import shade from '../shade';

// Benches plays exactly what Shade does: the same noise bed and weather-set FM bells.
const benches: Behavior = {
  id: 'benches',
  name: 'Benches',
  description:
    'The corner between the tennis courts and the park edge, along Jefferson and Central Avenues. Plays exactly ' +
    "what Shade plays: Shade's noise bed and FM bells, all set by the weather (see Shade).",
  sound: shade.sound,
};

export default benches;
