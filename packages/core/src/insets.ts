// Shrinking a zone's outline by a distance, for drawing its soft edge. An inset can split into several pieces where
// the zone narrows, or vanish, but never leaves the zone. Uses Clipper (clipper-lib), which offsets in an integer
// plane: the ring is projected to centimeters around its first corner, shrunk, and projected back.
import { ClipperOffset, EndType, JoinType, type Paths } from 'clipper-lib';
import type { Ring } from './geo';

const METERS_PER_DEGREE_LAT = 110_574;
const METERS_PER_DEGREE_LNG_AT_EQUATOR = 111_320;
const UNITS_PER_METER = 100;
// Rounded corners are approximated to within this many units (2.5 cm).
const ARC_TOLERANCE = 2.5;

// The outline shrunk by `meters`: closed rings (none if the zone is narrower than twice that everywhere).
export function insetRings(ring: Ring, meters: number): Ring[] {
  const [lng0, lat0] = ring[0];
  const kx = METERS_PER_DEGREE_LNG_AT_EQUATOR * Math.cos((lat0 * Math.PI) / 180) * UNITS_PER_METER;
  const ky = METERS_PER_DEGREE_LAT * UNITS_PER_METER;
  const path = ring.slice(0, -1).map(([lng, lat]) => ({
    X: Math.round((lng - lng0) * kx),
    Y: Math.round((lat - lat0) * ky),
  }));
  const offset = new ClipperOffset(2, ARC_TOLERANCE);
  offset.AddPath(path, JoinType.jtRound, EndType.etClosedPolygon);
  const solution: Paths = [];
  offset.Execute(solution, -meters * UNITS_PER_METER);
  return solution
    .filter((p) => p.length >= 3)
    .map((p) => {
      const points = p.map(({ X, Y }): [number, number] => [lng0 + X / kx, lat0 + Y / ky]);
      return [...points, points[0]];
    });
}
