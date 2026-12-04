// The walker's average speed over the last few seconds of fixes (trackSpeed in packages/core/src/speed.ts), stepped
// on with every new fix. Null until a fix has a speed, and while GPS is off (web, until "Use my location").
import { useState } from 'react';
import { NO_SPEED, trackSpeed, type Fix, type SpeedState } from '@ardsley-park-sound-walk/core';

type Tracked = { fix: Fix | null; state: SpeedState };

export function useAvgSpeed(fix: Fix | null): number | null {
  const [tracked, setTracked] = useState<Tracked>({ fix: null, state: NO_SPEED });
  if (tracked.fix === fix) return tracked.state.avgSpeedMs;
  // A new fix: step the average on from the last one (React's pattern for state that follows a changing input, as in
  // useLaps). Losing the fix clears it.
  const state = fix ? trackSpeed(fix, tracked.state) : NO_SPEED;
  setTracked({ fix, state });
  return state.avgSpeedMs;
}
