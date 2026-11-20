// Plays the walk by itself (docs/ARCHITECTURE.md, section 5.1), in the walker and the admin. Playback can't start from
// the background on iOS or Android, so the scheduler starts as soon as the walker opens: outside every zone it plays
// silence (walkPattern), and the music comes in when the position (GPS or the dragged dot) enters a zone. Web does the
// same, after its Start screen. The pattern is rebuilt when the values change, and in the admin when a zone or point
// is edited.
//
// The engine lives in a plain service (playbackService.ts, strudelPlayback.ts); this hook only tells it what to play
// and reads its state, so it behaves the same with and without StrictMode.
//
// With zoneDebug (the walker's EXPO_PUBLIC_ZONE_DEBUG=1), the zones speak their names over the music (zoneDebug.ts).
//
// Nothing here goes online: the walk has to play with no data connection. So no loadDefaultSamples() (it downloads
// strudel.cc's sample manifests, and offline it fails and takes playback with it). Samples the music uses are bundled
// in the app (sampleFiles.ts) and registered before playback starts, like the zone-debug clips; synths and noise need
// no files.
//
// Muting silences the output and nothing else: the scheduler keeps playing (so the audio session and Android's
// playback service stay up, and the music is where it should be when unmuted).
import { useEffect, useSyncExternalStore } from 'react';
import { stack } from '@strudel/core';
import type { Zone } from '@sound-walk/core';
import { walkPattern } from './playback';
import { SAMPLE_FILES } from './sampleFiles';
import { walkPlayback } from './strudelPlayback';
import type { WalkValues } from './values';
import { zoneDebugPattern, zoneDebugSummary, type ZoneDebug } from './zoneDebug';

export type { PlaybackState, PlaybackStatus } from './playbackService';

function pattern(zones: Zone[], values: WalkValues, zoneDebug: ZoneDebug | undefined) {
  const walk = walkPattern(zones, values);
  return zoneDebug ? stack(walk, zoneDebugPattern(zones, values, zoneDebug)) : walk;
}

export function useWalkPlayback(zones: Zone[], values: WalkValues, muted = false, zoneDebug?: ZoneDebug) {
  const inWalk = zones.some((zone) => (values.zones[zone.id] ?? 0) > 0);
  const { state, error } = useSyncExternalStore(walkPlayback.subscribe, walkPlayback.getSnapshot);

  const clips = zoneDebug?.clips;
  useEffect(() => {
    walkPlayback.start(clips ? [SAMPLE_FILES, clips] : [SAMPLE_FILES]);
    return () => walkPlayback.stop();
  }, [clips]);

  // Zones starting, stopping and changing level.
  useEffect(() => {
    walkPlayback.setPattern(pattern(zones, values, zoneDebug));
  }, [zones, values, zoneDebug]);

  useEffect(() => {
    walkPlayback.setMuted(muted);
  }, [muted]);

  const debugSummary = zoneDebug ? zoneDebugSummary(zones, values, zoneDebug) : null;
  useEffect(() => {
    if (debugSummary !== null) console.log(`[zone-debug] ${debugSummary}`);
  }, [debugSummary]);

  return { state, error, inWalk };
}
