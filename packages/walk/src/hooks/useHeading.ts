// The way the walker is walking (trackHeading in packages/core/src/heading.ts), stepped on with every new position:
// GPS, or the pin when it's moved. Null until they've walked a few meters; losing the position clears it.
import { useState } from 'react';
import { NO_HEADING, trackHeading, type HeadingState, type LngLat } from '@ardsley-park-sound-walk/core';

type Tracked = { position: LngLat | null; state: HeadingState };

export function useHeading(position: LngLat | null): number | null {
  const [tracked, setTracked] = useState<Tracked>({ position: null, state: NO_HEADING });
  if (tracked.position === position) return tracked.state.headingDeg;
  // A new position: step the heading on from the last one (React's pattern for state that follows a changing input,
  // as in useAvgSpeed).
  const state = position ? trackHeading(position, tracked.state) : NO_HEADING;
  setTracked({ position, state });
  return state.headingDeg;
}
