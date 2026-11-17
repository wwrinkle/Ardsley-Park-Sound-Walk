// Plays the walk by itself (docs/ARCHITECTURE.md, section 5.1), in the walker and the admin. Playback can't start from
// the background on iOS or Android, so the scheduler starts as soon as the walker opens and never stops: outside every
// zone it plays silence (walkPattern), and the music comes in when the position (GPS or the dragged dot) enters a zone.
// Web does the same, after its Start screen. The pattern is rebuilt when the values change, and in the admin when a
// zone or point is edited.
//
// With zoneDebug (the walker's EXPO_PUBLIC_ZONE_DEBUG=1), the zones speak their names over the music (zoneDebug.ts).
//
// Nothing here goes online: the walk has to play with no data connection. So no loadDefaultSamples() (it downloads
// strudel.cc's sample manifests, and offline it fails and takes playback with it). Samples the music uses are bundled
// in the app (sampleFiles.ts) and registered with bundledSamples() before playback starts, like the zone-debug clips;
// synths and noise need no files.
//
// Muting silences the output and nothing else: the scheduler keeps playing (so the audio session and Android's
// playback service stay up, and the music is where it should be when unmuted).
import { useEffect, useRef, useState } from 'react';
import { stack } from '@strudel/core';
import { bundledSamples, initStrudel } from 'rn-strudel';
import { getSuperdoughAudioController } from 'superdough';
import type { Zone } from '@sound-walk/core';
import { walkPattern } from './playback';
import { SAMPLE_FILES } from './sampleFiles';
import type { WalkValues } from './values';
import { zoneDebugPattern, zoneDebugSummary, type ZoneDebug } from './zoneDebug';

export type PlaybackState = 'starting' | 'playing' | 'failed';

// superdough's master gain, just before the speakers. resetGlobalEffects() (on every scheduler start) replaces it with a
// new one at full gain, so this is applied again after a start.
function setOutputMuted(muted: boolean) {
  const gain: GainNode | null | undefined = getSuperdoughAudioController().output?.destinationGain;
  if (gain) gain.gain.value = muted ? 0 : 1;
}

function pattern(zones: Zone[], values: WalkValues, zoneDebug: ZoneDebug | undefined) {
  const walk = walkPattern(zones, values);
  return zoneDebug ? stack(walk, zoneDebugPattern(zones, values, zoneDebug)) : walk;
}

export function useWalkPlayback(zones: Zone[], values: WalkValues, muted = false, zoneDebug?: ZoneDebug) {
  const inWalk = zones.some((zone) => (values.zones[zone.id] ?? 0) > 0);
  const [state, setState] = useState<PlaybackState>('starting');
  const [error, setError] = useState<string | null>(null);
  const latest = useRef({ zones, values, muted });
  useEffect(() => {
    latest.current = { zones, values, muted };
  }, [zones, values, muted]);

  useEffect(() => {
    let unmounted = false;
    void (async () => {
      const engine = await initStrudel();
      await bundledSamples(SAMPLE_FILES);
      if (zoneDebug) await bundledSamples(zoneDebug.clips);
      if (unmounted) return;
      engine.scheduler.setPattern(pattern(latest.current.zones, latest.current.values, zoneDebug));
      engine.scheduler.start();
      setOutputMuted(latest.current.muted);
      setState('playing');
    })().catch((err: unknown) => {
      console.warn('[walk] playback failed', err);
      if (unmounted) return;
      setError(String((err as Error)?.message ?? err));
      setState('failed');
    });
    return () => {
      unmounted = true;
      void initStrudel().then((engine) => engine.scheduler.stop());
    };
  }, []);

  // Zones starting, stopping and changing level.
  useEffect(() => {
    if (state !== 'playing') return;
    void initStrudel().then((engine) => engine.scheduler.setPattern(pattern(zones, values, zoneDebug)));
  }, [state, zones, values, zoneDebug]);

  const debugSummary = zoneDebug ? zoneDebugSummary(zones, values, zoneDebug) : null;
  useEffect(() => {
    if (debugSummary !== null) console.log(`[zone-debug] ${debugSummary}`);
  }, [debugSummary]);

  useEffect(() => {
    if (state === 'playing') setOutputMuted(muted);
  }, [state, muted]);

  return { state, error, inWalk };
}
