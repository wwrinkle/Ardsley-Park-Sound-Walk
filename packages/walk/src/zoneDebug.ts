// Zone debug: the walk speaks what it hears, for checking the zones on a phone with the screen locked. Every playing
// zone says its name every 4 seconds, at its level. A zone's distance point plays pink noise, silent at the zone's
// corner farthest from the point and loudest on it. A zone's lap point says "Lap n" (completed laps, from 0) between
// the names. All of it goes through Strudel, like the music, and plays only while its zone plays.
//
// The clips are bundled with the walker (scripts/zone-debug-clips.py, apps/walker/src/zoneDebugClips.ts) and loaded by
// useWalkPlayback; the walker turns this on with EXPO_PUBLIC_ZONE_DEBUG=1.
/// <reference path="./strudel.d.ts" />
import { cat, s, silence, stack } from '@strudel/core';
import type { BundledSample } from 'rn-strudel';
import { distanceMeters, type DistancePoint, type Zone } from '@sound-walk/core';
import { BEHAVIORS, type Behavior, type Pattern } from './behaviors';
import type { WalkValues } from './values';

export type ZoneDebug = {
  // For rn-strudel's bundledSamples(): zone_<id with underscores> per zone, and lap, an array saying "Lap 0", "Lap 1"...
  clips: Record<string, BundledSample | readonly BundledSample[]> & { lap: readonly BundledSample[] };
  // The walk's distance and lap points, with their positions.
  points: readonly DistancePoint[];
};

const NOISE_GAIN = 0.4;

export const zoneClipName = (zoneId: string) => `zone_${zoneId.replace(/-/g, '_')}`;

// The farthest any corner of the zone's outline is from the point.
export function farthestCornerMeters(zone: Zone, point: DistancePoint): number {
  return Math.max(...zone.ring.map((corner) => distanceMeters(point.position, corner)));
}

// 1 on the point, 0 at the zone's farthest corner (and beyond).
export function closeness(distance: number | null, farthest: number): number {
  if (distance === null || !(farthest > 0)) return 0;
  return Math.min(1, Math.max(0, 1 - distance / farthest));
}

// What the zone debug says, as one line for the log: the playing zones and lap counts, without the levels (which
// change on every fix). Logged when it changes, so a walk's log can be read against what was heard.
export function zoneDebugSummary(zones: Zone[], values: WalkValues, debug: ZoneDebug): string {
  const playing = zones.filter((zone) => (values.zones[zone.id] ?? 0) > 0).map((zone) => zone.id);
  const laps = debug.points
    .filter((p) => p.laps !== null && playing.includes(p.zone ?? ''))
    .map((p) => `${p.id} lap ${values.laps[p.id]?.laps ?? 0}`);
  return [playing.join(', ') || 'no zone', ...laps].join(' | ');
}

export function zoneDebugPattern(
  zones: Zone[],
  values: WalkValues,
  debug: ZoneDebug,
  behaviors: readonly Behavior[] = BEHAVIORS,
): Pattern {
  const patterns: Pattern[] = [];
  for (const zone of zones) {
    const level = values.zones[zone.id] ?? 0;
    if (level <= 0) continue;
    const index = behaviors.findIndex((b) => b.id === zone.id);
    const own = debug.points.filter((p) => p.zone === zone.id);

    // Name, then the lap (or a gap): one cycle each, 2 s at Strudel's default tempo. Zones start a second apart (by
    // their place in the behavior list), so two zones playing at once don't talk over each other as often.
    const lapPoint = own.find((p) => p.laps !== null);
    const laps = lapPoint ? (values.laps[lapPoint.id]?.laps ?? 0) : null;
    const lap = laps === null ? silence : s('lap').n(Math.min(laps, debug.clips.lap.length - 1));
    patterns.push(
      cat(s(zoneClipName(zone.id)), lap)
        .gain(level)
        .late((Math.max(0, index) % 4) / 2),
    );

    for (const point of own.filter((p) => p.laps === null)) {
      const gain =
        NOISE_GAIN * level * closeness(values.distances[point.id] ?? null, farthestCornerMeters(zone, point));
      if (gain > 0) patterns.push(s('pink').fast(4).gain(gain));
    }
  }
  return patterns.length > 0 ? stack(...patterns) : silence;
}
