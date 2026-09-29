// The walk's pattern: every playing zone's behavior, stacked. Rebuilt whenever the values change (the scheduler swaps
// it in on its next query, without a restart). Build it only after initStrudel(), which makes plain strings parse as
// mini-notation.
/// <reference path="./strudel.d.ts" />
import { isPattern, silence, stack } from '@strudel/core';
import type { Zone } from '@sound-walk/core';
import { BEHAVIOR_SOUNDS, type BehaviorSound, type Pattern } from './behaviors';
import type { WalkValues } from './values';

export function walkPattern(
  zones: Zone[],
  values: WalkValues,
  sounds: Record<string, BehaviorSound> = BEHAVIOR_SOUNDS
): Pattern {
  const patterns: Pattern[] = [];
  for (const zone of zones) {
    const level = values.zones[zone.id] ?? 0;
    if (level <= 0) continue;
    const sound = sounds[zone.behavior];
    if (!sound) {
      console.warn(`[walk] zone ${zone.id}: no sound for behavior ${zone.behavior}`);
      continue;
    }
    // One broken behavior shouldn't silence the rest of the walk.
    try {
      const pattern = sound({ level, params: zone.params, zone, values });
      if (isPattern(pattern)) patterns.push(pattern);
      else console.warn(`[walk] zone ${zone.id}: ${zone.behavior} returned ${String(pattern)}, not a pattern`);
    } catch (err) {
      console.warn(`[walk] zone ${zone.id}: ${zone.behavior} threw`, err);
    }
  }
  return patterns.length > 0 ? stack(...patterns) : silence;
}
