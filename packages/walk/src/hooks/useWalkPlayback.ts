// Plays the walk by itself (docs/ARCHITECTURE.md, section 5.1), in the walker and the admin. Playback can't start from
// the background on iOS or Android, so the transport starts as soon as the walker opens: outside every zone nothing
// plays, and the music comes in when the position (GPS or the dragged dot) enters a zone. Web does the same, after its
// Start screen. The mix follows the values, and in the admin every edit to a zone or point (createZoneMixer).
//
// The engine lives in a plain service (playbackService.ts, tonePlayback.ts); this hook only tells it what to play and
// reads its state, so it behaves the same with and without StrictMode.
//
// With zoneDebug (the walker's EXPO_PUBLIC_ZONE_DEBUG=1), the zones speak their names over the music (zoneDebug.ts).
//
// Nothing here goes online: the walk has to play with no data connection. Samples the music uses are bundled in the app
// (sampleFiles.ts); synths and noise need no files.
//
// Muting silences the output and nothing else: the transport keeps playing (so the audio session and Android's
// playback service stay up, and the music is where it should be when unmuted).
import { useEffect, useSyncExternalStore } from 'react';
import type { Zone } from '@ardsley-park-sound-walk/core';
import { SAMPLE_FILES } from '../samples/sampleFiles';
import { walkPlayback } from '../playback/tonePlayback';
import type { WalkValues } from '../values/walkValues';
import { zoneDebugSummary, type ZoneDebug } from '../debug/zoneDebug';

export type { PlaybackState, PlaybackStatus } from '../playback/playbackService';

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
    walkPlayback.setScene({ zones, values, zoneDebug });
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
