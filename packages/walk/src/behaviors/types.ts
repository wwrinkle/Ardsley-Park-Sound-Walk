/// <reference path="../strudel.d.ts" />
import type { ParamValue, Zone } from '@sound-walk/core';
import type { WalkValues } from '../values';

// A Strudel pattern (strudel.d.ts).
export type Pattern = StrudelPattern;

export type BehaviorContext = {
  // The zone's level, above 0 and up to 1 (a behavior is only called while its zone is playing).
  level: number;
  // The zone's params from zone-data.json, with the registry's defaults filled in.
  params: Record<string, ParamValue>;
  zone: Zone;
  // Everything a pattern may act on: other zones' levels, distances, laps, weather (values.ts).
  values: WalkValues;
};

// What a behavior plays: any calculation, then one pattern. Called again whenever the walk's values change, so it
// should be quick and have no side effects.
export type BehaviorSound = (context: BehaviorContext) => Pattern;
