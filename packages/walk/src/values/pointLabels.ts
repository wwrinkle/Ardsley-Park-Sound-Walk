// What the rich view's map shows at the walk's points (docs/ARCHITECTURE.md, section 5.1): the distance to each
// active distance point, on its line, and each lap point's lap count, above it. Shared by the walker and the admin.
import { formatDistance, type DistancePoint, type UnitSystem } from '@ardsley-park-sound-walk/core';
import type { WalkValues } from './walkValues';

// The points lines are drawn to: global points, and the points of the zones playing.
export function activePointIds(points: DistancePoint[], values: WalkValues): string[] {
  return points.filter((p) => p.zone === null || (values.zones[p.zone] ?? 0) > 0).map((p) => p.id);
}

// Label text by point id (SoundMap's pointLabels): "45 m" / "150 ft" for an active distance point with a distance,
// "1 lap" / "3 laps" for every lap point.
export function pointLabels(points: DistancePoint[], values: WalkValues, units: UnitSystem): Record<string, string> {
  const active = new Set(activePointIds(points, values));
  const labels: Record<string, string> = {};
  for (const point of points) {
    if (point.laps) {
      const laps = values.laps[point.id]?.laps ?? 0;
      labels[point.id] = `${laps} ${laps === 1 ? 'lap' : 'laps'}`;
    } else if (active.has(point.id) && values.distances[point.id] !== undefined) {
      labels[point.id] = formatDistance(values.distances[point.id], units);
    }
  }
  return labels;
}
