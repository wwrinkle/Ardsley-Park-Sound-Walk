// The walker's heading: the compass bearing they're walking in, from how their position moves. It's taken over a few
// meters of walking, not fix to fix, so GPS wandering while the walker stands still doesn't swing it round; standing
// still keeps the last heading. Null until the walker has moved that far. It works the same for the pin (web, and the
// simulate mode), whose moves are the walker's.
//
// The phone's compass isn't used: in a pocket or a bag it points anywhere, while the walker faces the way they walk.
import { bearingDeg, distanceMeters, type LngLat } from './geo';

export const HEADING_MIN_MOVE_M = 4;

export type HeadingState = {
  // Where the walker was when the heading was last taken, or null before the first position.
  from: LngLat | null;
  // Degrees clockwise from north, 0 to 360, or null until the walker has moved HEADING_MIN_MOVE_M.
  headingDeg: number | null;
};

export const NO_HEADING: HeadingState = { from: null, headingDeg: null };

// Steps the heading on with a new position.
export function trackHeading(position: LngLat, state: HeadingState, minMoveM = HEADING_MIN_MOVE_M): HeadingState {
  if (!state.from) return { from: position, headingDeg: state.headingDeg };
  if (distanceMeters(state.from, position) < minMoveM) return state;
  return { from: position, headingDeg: bearingDeg(state.from, position) };
}
