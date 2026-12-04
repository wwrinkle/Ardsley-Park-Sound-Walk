// Zone debug: the walk speaks what it hears, for checking the zones on a phone with the screen locked. Every playing
// zone says its name every 4 seconds, at its level. A zone's distance point plays pink noise, silent at the zone's
// corner farthest from the point and loudest on it. A zone's lap point says "Lap n" (completed laps, from 0) between
// the names. Each plays only while its zone plays.
//
// The clips are bundled with the walker (scripts/zone-debug-clips.py, apps/walker/src/zoneDebugClips.ts) and loaded by
// useWalkPlayback; the walker turns this on with EXPO_PUBLIC_ZONE_DEBUG=1. zoneDebugPlayer.ts plays these events.
import { distanceMeters, type DistancePoint, type Zone } from '@ardsley-park-sound-walk/core';
import { BEHAVIORS, type Behavior } from '../behaviors';
import type { SampleEntry } from '../samples';
import type { WalkValues } from '../values/walkValues';

export type ZoneDebug = {
  // zone_<id with underscores> per zone, and lap, an array saying "Lap 0", "Lap 1"...
  clips: Readonly<Record<string, SampleEntry>> & { lap: readonly (number | string)[] };
  // The walk's distance and lap points, with their positions.
  points: readonly DistancePoint[];
};

const NOISE_GAIN = 0.4;
// The events are on a grid of half seconds: four to a 2-second bar.
const STEPS_PER_BAR = 4;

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

export type ZoneDebugEvent =
  { kind: 'clip'; name: string; index: number; gain: number } | { kind: 'noise'; gain: number };

// What plays at this half-second step of the transport.
export function zoneDebugEvents(
  zones: Zone[],
  values: WalkValues,
  debug: ZoneDebug,
  step: number,
  behaviors: readonly Behavior[] = BEHAVIORS,
): ZoneDebugEvent[] {
  const events: ZoneDebugEvent[] = [];
  for (const zone of zones) {
    const level = values.zones[zone.id] ?? 0;
    if (level <= 0) continue;
    const place = behaviors.findIndex((b) => b.id === zone.id);
    const own = debug.points.filter((p) => p.zone === zone.id);

    // Name, then the lap (or a gap): a bar each. Zones start a second apart (by their place in the behavior list), so
    // two zones playing at once don't talk over each other as often.
    const delay = (Math.max(0, place) % 4) * (STEPS_PER_BAR / 2);
    const phase = (((step - delay) % (2 * STEPS_PER_BAR)) + 2 * STEPS_PER_BAR) % (2 * STEPS_PER_BAR);
    if (phase === 0) events.push({ kind: 'clip', name: zoneClipName(zone.id), index: 0, gain: level });
    const lapPoint = own.find((p) => p.laps !== null);
    if (phase === STEPS_PER_BAR && lapPoint) {
      const laps = values.laps[lapPoint.id]?.laps ?? 0;
      events.push({ kind: 'clip', name: 'lap', index: Math.min(laps, debug.clips.lap.length - 1), gain: level });
    }

    for (const point of own.filter((p) => p.laps === null)) {
      const gain =
        NOISE_GAIN * level * closeness(values.distances[point.id] ?? null, farthestCornerMeters(zone, point));
      if (gain > 0) events.push({ kind: 'noise', gain });
    }
  }
  return events;
}
