// Shrinking a zone by a distance, for drawing its soft edge: its outline moves in and its holes grow. An inset can
// split into several pieces where the zone narrows, or vanish, but never leaves the zone. Uses Clipper (clipper-lib),
// which offsets in an integer plane: the rings are projected to centimeters around the first corner, shrunk, and
// projected back.
import { ClipperOffset, EndType, JoinType, PolyTree, type Path, type PolyNode } from 'clipper-lib';
import type { LngLat, Ring } from './geo';

const METERS_PER_DEGREE_LAT = 110_574;
const METERS_PER_DEGREE_LNG_AT_EQUATOR = 111_320;
const UNITS_PER_METER = 100;
// Rounded corners are approximated to within this many units (2.5 cm).
const ARC_TOLERANCE = 2.5;

// A zone (its outline, counter-clockwise, then any holes, clockwise) shrunk by `meters`: polygons in the same form,
// outline then holes, closed (none if the zone is narrower than twice that everywhere).
export function insetPolygons(rings: Ring[], meters: number): Ring[][] {
  const [lng0, lat0] = rings[0][0];
  const kx = METERS_PER_DEGREE_LNG_AT_EQUATOR * Math.cos((lat0 * Math.PI) / 180) * UNITS_PER_METER;
  const ky = METERS_PER_DEGREE_LAT * UNITS_PER_METER;
  const offset = new ClipperOffset(2, ARC_TOLERANCE);
  for (const ring of rings) {
    const path = ring.slice(0, -1).map(([lng, lat]) => ({
      X: Math.round((lng - lng0) * kx),
      Y: Math.round((lat - lat0) * ky),
    }));
    offset.AddPath(path, JoinType.jtRound, EndType.etClosedPolygon);
  }
  // A tree keeps each hole with the piece it's in: an outline's children are its holes, a hole's children are
  // pieces inside it.
  const tree = new PolyTree();
  offset.Execute(tree, -meters * UNITS_PER_METER);
  const toRing = (path: Path): Ring => {
    const points = path.map(({ X, Y }): LngLat => [lng0 + X / kx, lat0 + Y / ky]);
    return [...points, points[0]];
  };
  const polygons: Ring[][] = [];
  const visit = (outlines: PolyNode[]) => {
    for (const outline of outlines) {
      if (outline.Contour().length < 3) continue;
      const holes = outline.Childs().filter((h) => h.Contour().length >= 3);
      polygons.push([toRing(outline.Contour()), ...holes.map((h) => toRing(h.Contour()))]);
      for (const hole of holes) visit(hole.Childs());
    }
  };
  visit(tree.Childs());
  return polygons;
}

// A zone without holes shrunk by `meters`: the outlines of insetPolygons.
export function insetRings(ring: Ring, meters: number): Ring[] {
  return insetPolygons([ring], meters).map(([outline]) => outline);
}
