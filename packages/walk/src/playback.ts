// The walk's pattern: every playing zone's behavior, stacked. Rebuilt whenever the values change (the scheduler swaps
// it in on its next query, without a restart). Build it only after initStrudel(), which makes plain strings parse as
// mini-notation.
/// <reference path="./strudel.d.ts" />
import { isPattern, silence, stack } from '@strudel/core';
import type { Zone } from '@sound-walk/core';
import { BEHAVIORS, type Behavior, type Pattern, type PointValue } from './behaviors';
import type { WalkValues } from './values';

export function walkPattern(zones: Zone[], values: WalkValues, behaviors: readonly Behavior[] = BEHAVIORS): Pattern {
  const playing = zones.filter((zone) => (values.zones[zone.id] ?? 0) > 0);
  const points = activePoints(playing, values, behaviors);
  const patterns: Pattern[] = [];
  for (const zone of playing) {
    const behavior = behaviors.find((b) => b.id === zone.id);
    if (!behavior) {
      console.warn(`[walk] zone ${zone.id}: no behavior registered`);
      continue;
    }
    // One broken behavior shouldn't silence the rest of the walk.
    try {
      const pattern = behavior.sound({ level: values.zones[zone.id], zone, points, values });
      if (isPattern(pattern)) patterns.push(pattern);
      else console.warn(`[walk] zone ${zone.id} returned ${String(pattern)}, not a pattern`);
    } catch (err) {
      console.warn(`[walk] zone ${zone.id} threw`, err);
    }
  }
  return patterns.length > 0 ? stack(...patterns) : silence;
}

// The points of the playing zones, with their values, by id: what every playing behavior gets.
export function activePoints(
  playing: Zone[],
  values: WalkValues,
  behaviors: readonly Behavior[] = BEHAVIORS,
): Record<string, PointValue> {
  const points: Record<string, PointValue> = {};
  for (const zone of playing) {
    for (const p of behaviors.find((b) => b.id === zone.id)?.points ?? []) {
      points[p.id] = {
        id: p.id,
        name: p.name,
        zone: zone.id,
        kind: p.kind,
        distance: values.distances[p.id] ?? null,
        laps: p.kind === 'lap' ? (values.laps[p.id] ?? null) : null,
      };
    }
  }
  return points;
}
