import type { Pattern } from '@strudel/core';
import type { RegisteredPoint, Zone } from '@sound-walk/core';
import type { LapValue, WalkValues } from '../values';

// A Strudel pattern. rn-strudel declares Strudel's types (its src/strudel.d.ts).
export type { Pattern };

// A point a zone registers: a distance point, or a lap point with its lap settings (all optional, LAP_DEFAULTS in
// packages/core/src/laps.ts). The admin places it.
export type PointDefinition = RegisteredPoint;

// A registered point, live.
export type PointValue = {
  id: string;
  name: string;
  // The zone that registered it.
  zone: string;
  kind: 'distance' | 'lap';
  // Meters from the walker, or null before there is a position or while the point isn't placed.
  distance: number | null;
  // A lap point's count (completed laps, progress through the next from 0 to 1), or null for a distance point or one
  // that isn't placed.
  laps: LapValue | null;
};

export type BehaviorContext = {
  // The zone's level, above 0 and up to 1 (a behavior is only called while its zone is playing).
  level: number;
  zone: Zone;
  // The points of every zone playing now, this one's and the others', by id: `points.playground?.distance`. A
  // point is here exactly while its zone plays; its distance is null until it's placed in the admin.
  points: Record<string, PointValue>;
  // Everything the walk knows now, which a pattern may act on: position, speed, every zone's level, all distances,
  // laps, weather (WalkValues, values.ts): `walk.weather?.windSpeedMs`. To switch on speed, use `walk.avgSpeedMs` (steady)
  // rather than `walk.speedMs` (the latest fix's, noisy), with getSpeedIndex (utils/range.ts).
  walk: WalkValues;
};

// What a behavior plays: any calculation, then one pattern. Called again whenever the walk's values change, so it
// should be quick and have no side effects.
export type BehaviorSound = (context: BehaviorContext) => Pattern;

// A zone of the walk. Each behavior file defines one, and registering it (index.ts) makes the zone: the admin lists
// it with its points, and places its polygon and the points in walk-data/zone-data.json under their ids.
export type Behavior = {
  // Stable, lowercase words joined by hyphens ("ardsley-park"). zone-data.json refers to the zone by it, so renaming
  // one leaves its polygon behind.
  id: string;
  name: string;
  // For the admin: what the zone plays, and how it uses its points.
  description: string;
  // The zone's distance and lap points. Ids are unique across the walk's zones and points (walkArea.test.ts checks):
  // renaming one leaves its position behind.
  points?: readonly PointDefinition[];
  sound: BehaviorSound;
};
