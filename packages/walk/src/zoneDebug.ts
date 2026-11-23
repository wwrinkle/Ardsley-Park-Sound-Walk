// Zone debug: what the walk hears, for checking the zones on a phone with the screen locked. Logs the playing zones
// and lap counts. The spoken names and the distance noise are silent while they're ported to Tone.js; the Strudel
// version: git show 0a643a3:packages/walk/src/zoneDebug.ts
//
// The clips are bundled with the walker (scripts/zone-debug-clips.py, apps/walker/src/zoneDebugClips.ts); the walker turns
// this on with EXPO_PUBLIC_ZONE_DEBUG=1.
import { distanceMeters, type DistancePoint, type Zone } from '@sound-walk/core';
import type { WalkValues } from './values';

export type ZoneDebug = {
  // zone_<id with underscores> per zone, and lap, an array saying "Lap 0", "Lap 1"...
  clips: Record<string, unknown> & { lap: readonly unknown[] };
  // The walk's distance and lap points, with their positions.
  points: readonly DistancePoint[];
};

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
