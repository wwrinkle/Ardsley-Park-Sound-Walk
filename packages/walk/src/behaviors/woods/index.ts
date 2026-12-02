import { createCrackleBed } from '../../noise/crackle';
import type { Behavior, BehaviorContext } from '../types';

export const DARKEST_POINT = 'darkest-point';
// Within 10 ft of Darkest Point there's no crackle: a theme of its own will play there.
export const QUIET_M = 3.048;
// Where the woods overlap the walking track, the crackle's level (against 1 elsewhere). The track zone's own level
// fades it in and out at the track's edges.
export const TRACK_LEVEL = 0.4;
// How quickly the crackle follows the walker, in seconds: the fixes come about once a second.
const FOLLOW_S = 1;

// The crackle's level: 1 through the woods, lowered toward TRACK_LEVEL as the walking track plays, 0 near Darkest Point.
export function crackleLevel(darkestM: number | null | undefined, trackLevel: number): number {
  if (typeof darkestM === 'number' && darkestM < QUIET_M) return 0;
  return 1 - (1 - TRACK_LEVEL) * Math.min(1, Math.max(0, trackLevel));
}

const levelOf = ({ points, walk }: BehaviorContext) =>
  crackleLevel(points[DARKEST_POINT]?.distance, walk.zones['walking-track'] ?? 0);

const woods: Behavior = {
  id: 'woods',
  name: 'Woods',
  description:
    "From the park's edge on Meyer Avenue across the walking track, to its inner edge. Darkest Point marks the " +
    'darkest spot in the woods. A bed of crackle throughout, lowered where the woods overlap the walking track, ' +
    'and none within 10 ft of Darkest Point (a theme will play there).',
  points: [{ id: DARKEST_POINT, name: 'Darkest Point', kind: 'distance' }],
  sound: (context, output) => {
    const bed = createCrackleBed(output, levelOf(context));
    return {
      update: (next) => bed.setLevel(levelOf(next), FOLLOW_S),
      dispose: () => bed.dispose(),
    };
  },
};

export default woods;
