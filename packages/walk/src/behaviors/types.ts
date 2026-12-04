import type { ToneAudioNode } from 'tone';
import type { RegisteredPoint, Zone } from '@ardsley-park-sound-walk/core';
import type { LapValue, WalkValues } from '../values/walkValues';

// Where a zone connects its sound: the zone's own gain, which follows its level and fades it in and out.
export type ZoneOutput = ToneAudioNode;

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
  // Its compass bearing from the walker, in degrees clockwise from north, or null like the distance. Against
  // `walk.headingDeg` it says where the point is around the walker (pointPan, music/direction.ts).
  bearing: number | null;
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
  // laps, weather (WalkValues, values/walkValues.ts): `walk.weather?.windSpeedMs`. To switch on speed, use
  // `walk.avgSpeedMs` (steady) rather than `walk.speedMs` (the latest fix's, noisy), with getSpeedIndex
  // (music/range.ts).
  walk: WalkValues;
};

// A zone's running sound. `update` is called whenever the walk's values change, so it should be quick: set params and
// choose what plays next, without making new nodes. `dispose` must dispose everything `sound` made (synths, effects,
// loops, parts). The zone's level is applied for you, on its output.
export type ZoneSound = {
  update?: (context: BehaviorContext) => void;
  dispose: () => void;
};

// What a behavior plays: called once as the walker enters the zone, to make its Tone.js nodes and connect them to
// `output`. Make nodes here, never as the file loads: they need the running audio context, and each entry gets its own.
export type BehaviorSound = (context: BehaviorContext, output: ZoneOutput) => ZoneSound;

// A zone of the walk. Each behavior folder's index.ts defines one, and registering it (index.ts) makes the zone: the admin lists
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
  // Every sample the zone can play, by pack (a folder of packages/walk/samples): the MIDI notes it plays on an
  // instrument, the names of the clips it plays from a kit. Only what these reach ships in the apps
  // (packages/walk/src/samples/shipSamples.ts); a sample left out here is never loaded.
  samples?: () => Readonly<Record<string, readonly (number | string)[]>>;
  sound: BehaviorSound;
};
