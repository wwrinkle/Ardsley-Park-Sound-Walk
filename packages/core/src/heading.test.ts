import { bearingDeg, offsetMeters, type LngLat } from './geo';
import { NO_HEADING, trackHeading } from './heading';

const START: LngLat = [-75.15, 40.126];
// A point `east` and `north` meters from START.
const at = (east: number, north: number): LngLat => {
  const [mx, my] = offsetMeters(START, [START[0] + 0.001, START[1] + 0.001]);
  return [START[0] + (east / mx) * 0.001, START[1] + (north / my) * 0.001];
};

test('bearingDeg is clockwise from north', () => {
  expect(bearingDeg(START, at(0, 10))).toBeCloseTo(0);
  expect(bearingDeg(START, at(10, 0))).toBeCloseTo(90);
  expect(bearingDeg(START, at(0, -10))).toBeCloseTo(180);
  expect(bearingDeg(START, at(-10, 0))).toBeCloseTo(270);
});

test('the heading is taken over a few meters of walking, and kept standing still', () => {
  let state = trackHeading(START, NO_HEADING);
  expect(state.headingDeg).toBeNull();
  // GPS wandering a meter or two doesn't set it.
  state = trackHeading(at(1, 2), state);
  expect(state.headingDeg).toBeNull();
  state = trackHeading(at(0, 5), state);
  expect(state.headingDeg).toBeCloseTo(0);
  // Turning east: it follows once the walker has gone far enough from where it was last taken.
  state = trackHeading(at(2, 5), state);
  expect(state.headingDeg).toBeCloseTo(0);
  state = trackHeading(at(5, 5), state);
  expect(state.headingDeg).toBeCloseTo(90);
});
