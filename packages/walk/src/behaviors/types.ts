/// <reference path="../strudel.d.ts" />
import type { Zone } from '@sound-walk/core';
import type { LapValue, WalkValues } from '../values';

// A Strudel pattern (strudel.d.ts).
export type Pattern = StrudelPattern;

// One of the zone's distance points (added in the admin), live.
export type PointValue = {
  id: string;
  name: string;
  // Meters from the walker, or null before there is a position.
  distance: number | null;
  // A lap point's count (completed laps, progress through the next from 0 to 1), or null for a plain distance point.
  laps: LapValue | null;
};

export type BehaviorContext = {
  // The zone's level, above 0 and up to 1 (a behavior is only called while its zone is playing).
  level: number;
  zone: Zone;
  // The zone's distance and lap points, in file order. They are placed in the admin, so a behavior shouldn't count on
  // any being there: find one by name, or take the nearest, and play something sensible without.
  points: PointValue[];
  // Everything a pattern may act on: other zones' levels, all distances, laps, weather (values.ts).
  values: WalkValues;
};

// What a behavior plays: any calculation, then one pattern. Called again whenever the walk's values change, so it
// should be quick and have no side effects.
export type BehaviorSound = (context: BehaviorContext) => Pattern;

// A zone of the walk. Each behavior file defines one, and registering it (index.ts) makes the zone: the admin lists
// it, and places its polygon and points in walk-data/zone-data.json under its id.
export type Behavior = {
  // Stable, lowercase words joined by hyphens ("ardsley-park"). zone-data.json refers to the zone by it, so renaming
  // one leaves its polygon behind.
  id: string;
  name: string;
  // For the admin: what the zone plays, and how it uses its points.
  description: string;
  sound: BehaviorSound;
};
