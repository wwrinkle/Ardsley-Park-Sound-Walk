// The walk's pattern: every playing zone's behavior, stacked. Rebuilt whenever the values change (the scheduler swaps
// it in on its next query, without a restart). Build it only after initStrudel(), which makes plain strings parse as
// mini-notation.
/// <reference path="./strudel.d.ts" />
import { isPattern, silence, stack } from '@strudel/core';
import type { DistancePoint, Zone } from '@sound-walk/core';
import { BEHAVIORS, type Behavior, type Pattern, type PointValue } from './behaviors';
import type { WalkValues } from './values';

export function walkPattern(
  zones: Zone[],
  points: DistancePoint[],
  values: WalkValues,
  behaviors: readonly Behavior[] = BEHAVIORS
): Pattern {
  const patterns: Pattern[] = [];
  for (const zone of zones) {
    const level = values.zones[zone.id] ?? 0;
    if (level <= 0) continue;
    const behavior = behaviors.find((b) => b.id === zone.id);
    if (!behavior) {
      console.warn(`[walk] zone ${zone.id}: no behavior registered`);
      continue;
    }
    // One broken behavior shouldn't silence the rest of the walk.
    try {
      const pattern = behavior.sound({ level, zone, points: zonePoints(zone.id, points, values), values });
      if (isPattern(pattern)) patterns.push(pattern);
      else console.warn(`[walk] zone ${zone.id} returned ${String(pattern)}, not a pattern`);
    } catch (err) {
      console.warn(`[walk] zone ${zone.id} threw`, err);
    }
  }
  return patterns.length > 0 ? stack(...patterns) : silence;
}

// A zone's distance and lap points with their values, for its behavior.
export function zonePoints(zoneId: string, points: DistancePoint[], values: WalkValues): PointValue[] {
  return points
    .filter((p) => p.zone === zoneId)
    .map((p) => ({
      id: p.id,
      name: p.name,
      distance: values.distances[p.id] ?? null,
      laps: p.laps ? (values.laps[p.id] ?? null) : null,
    }));
}
