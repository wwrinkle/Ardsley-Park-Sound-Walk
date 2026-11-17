// Which slot `value` falls in, from 0 to segments - 1. Slot 0 is everything below `min` and the last slot everything
// from `max` up; the segments - 2 slots between split min..max evenly. Each slot includes its low edge and not its high
// one. So with 6 segments from 0.5 to 2.5: [-Infinity, 0.5), [0.5, 1), [1, 1.5), [1.5, 2), [2, 2.5), [2.5, Infinity).
//
// Pass an array's length as `segments` to get an index into it. Computed directly rather than by searching a list of
// slots, since the slots are evenly spaced.
export const getRangeIndex = (value: number, segments: number, min: number, max: number): number => {
  if (Number.isNaN(value)) throw new Error(`Value ${value} is out of range`);
  if (!Number.isInteger(segments) || segments < 3) throw new Error(`segments must be an integer of 3 or more`);
  if (!(max > min)) throw new Error(`max must be above min`);

  if (value < min) return 0;
  if (value >= max) return segments - 1;
  const width = (max - min) / (segments - 2);
  // The clamp keeps floating-point rounding just below max from giving the open slot's index.
  return Math.min(1 + Math.floor((value - min) / width), segments - 2);
};

// Which speed slot `speedMs` (meters per second; use walk.avgSpeedMs, which is steady, not walk.speedMs) falls in,
// from 0 to segments - 1 (getRangeIndex): slot 0 is everything below minDefinedSpeed, the last everything from
// maxDefinedSpeed up, and the slots between split that range evenly. Pass an array's length as `segments`.
//
// The defaults give half-meter-per-second slots: [0, 0.5) standing or dawdling, [0.5, 1), [1, 1.5) a stroll,
// [1.5, 2) a brisk walk, [2, 2.5), and [2.5, Infinity) jogging and up.
export const getSpeedIndex = (speedMs: number, segments = 6, minDefinedSpeed = 0.5, maxDefinedSpeed = 2.5): number =>
  getRangeIndex(speedMs, segments, minDefinedSpeed, maxDefinedSpeed);
