import { distanceToRingMeters, isInsidePolygon, type LngLat, type Ring } from './geo';
import { insetPolygons, insetRings } from './insets';

const metersPerDegreeLng = 111_320 * Math.cos((40.126 * Math.PI) / 180);
const metersPerDegreeLat = 110_574;

// A rectangle w x h meters with its south-west corner at the origin, counter-clockwise.
function rect(w: number, h: number, [x0, y0]: LngLat = [-75.152, 40.125]): Ring {
  const x1 = x0 + w / metersPerDegreeLng;
  const y1 = y0 + h / metersPerDegreeLat;
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
    [x0, y0],
  ];
}

describe('insetRings', () => {
  it('shrinks a zone by the distance, staying inside it', () => {
    const zone = rect(200, 100);
    const [inset, ...rest] = insetRings(zone, 20);
    expect(rest).toEqual([]);
    for (const corner of inset.slice(0, -1)) {
      expect(isInsidePolygon(corner, zone)).toBe(true);
      expect(distanceToRingMeters(corner, zone)).toBeGreaterThan(19.9);
      expect(distanceToRingMeters(corner, zone)).toBeLessThan(20.1);
    }
  });

  it('splits where the zone narrows, and vanishes where it is too thin', () => {
    // Two 60 m squares joined by a 10 m wide, 40 m long neck.
    const m = (x: number, y: number): LngLat => [-75.152 + x / metersPerDegreeLng, 40.125 + y / metersPerDegreeLat];
    const dumbbell: Ring = [
      m(0, 0),
      m(60, 0),
      m(60, 25),
      m(100, 25),
      m(100, 0),
      m(160, 0),
      m(160, 60),
      m(100, 60),
      m(100, 35),
      m(60, 35),
      m(60, 60),
      m(0, 60),
      m(0, 0),
    ];
    expect(insetRings(dumbbell, 3)).toHaveLength(1);
    expect(insetRings(dumbbell, 10)).toHaveLength(2);
    expect(insetRings(dumbbell, 40)).toEqual([]);
  });

  it('returns closed rings', () => {
    for (const r of insetRings(rect(100, 100), 10)) expect(r[r.length - 1]).toEqual(r[0]);
  });
});

describe('insetPolygons', () => {
  it('grows a hole as it shrinks the outline', () => {
    const outline = rect(200, 200);
    // A 100 m square hole in the middle, clockwise.
    const hole = rect(100, 100, [-75.152 + 50 / metersPerDegreeLng, 40.125 + 50 / metersPerDegreeLat]).reverse();
    const [polygon, ...rest] = insetPolygons([outline, hole], 20);
    expect(rest).toEqual([]);
    const [insetOutline, insetHole] = polygon;
    expect(polygon).toHaveLength(2);
    for (const corner of insetHole.slice(0, -1)) {
      expect(isInsidePolygon(corner, hole)).toBe(false);
      expect(distanceToRingMeters(corner, hole)).toBeGreaterThan(19.9);
      expect(distanceToRingMeters(corner, hole)).toBeLessThan(20.1);
    }
    for (const corner of insetOutline.slice(0, -1)) expect(isInsidePolygon(corner, outline)).toBe(true);
  });

  it('vanishes once the ring round a hole is used up', () => {
    const outline = rect(200, 200);
    const hole = rect(100, 100, [-75.152 + 50 / metersPerDegreeLng, 40.125 + 50 / metersPerDegreeLat]).reverse();
    // The ring is 50 m wide: more than 25 m in from both sides leaves nothing.
    expect(insetPolygons([outline, hole], 30)).toEqual([]);
  });
});
