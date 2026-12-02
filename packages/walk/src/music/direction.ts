// Where a point is around the walker, for panning its voice: from the point's bearing (PointValue.bearing) against the
// way the walker is walking (walk.headingDeg). Ahead is the middle, to the right is right, behind is the middle again
// but muffled (`behind`), since stereo alone can't tell front from back.
//
// Close to a point its bearing swings round with every meter of GPS wandering, so within NEAR_M the direction eases
// to the middle, and standing on the point it is simply there.
export const NEAR_M = 3;

export type Direction = {
  // -1 left to 1 right.
  pan: number;
  // 0 ahead (or beside) to 1 straight behind.
  behind: number;
};

export const CENTERED: Direction = { pan: 0, behind: 0 };

export function pointDirection(
  bearingDeg: number | null | undefined,
  distanceM: number | null | undefined,
  headingDeg: number | null | undefined,
): Direction {
  if (bearingDeg == null || distanceM == null || headingDeg == null) return CENTERED;
  const relative = ((bearingDeg - headingDeg) * Math.PI) / 180;
  const sure = Math.min(1, distanceM / NEAR_M);
  return { pan: sure * Math.sin(relative), behind: (sure * (1 - Math.cos(relative))) / 2 };
}

// A low-pass cutoff for how far behind a point is: open ahead, closing to BEHIND_HZ straight behind (in equal steps of
// pitch, so it sounds even).
const OPEN_HZ = 18000;
const BEHIND_HZ = 2500;
export const behindCutoffHz = (behind: number) => OPEN_HZ * (BEHIND_HZ / OPEN_HZ) ** behind;
