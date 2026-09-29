// Plays the walk by itself (docs/ARCHITECTURE.md, section 5.1), in the walker and the admin. Playback can't start from
// the background on iOS or Android, so the scheduler starts as soon as the walker opens and never stops: outside every
// zone it plays silence (walkPattern), and the music comes in when the position (GPS or the dragged dot) enters a zone.
// Web does the same, after its Start screen. The pattern is rebuilt when the values change, and in the admin when a
// zone or point is edited.
//
// Muting silences the output and nothing else: the scheduler keeps playing (so the audio session and Android's
// playback service stay up, and the music is where it should be when unmuted).
import { useEffect, useRef, useState } from 'react';
import { initStrudel, loadDefaultSamples } from 'rn-strudel';
import { getSuperdoughAudioController } from 'superdough';
import type { Zone } from '@sound-walk/core';
import { walkPattern } from './playback';
import type { WalkValues } from './values';

export type PlaybackState = 'starting' | 'playing' | 'failed';

// superdough's master gain, just before the speakers. resetGlobalEffects() (on every scheduler start) replaces it with a
// new one at full gain, so this is applied again after a start.
function setOutputMuted(muted: boolean) {
  const gain: GainNode | null | undefined = getSuperdoughAudioController().output?.destinationGain;
  if (gain) gain.gain.value = muted ? 0 : 1;
}

export function useWalkPlayback(zones: Zone[], values: WalkValues, muted = false) {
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
      await loadDefaultSamples();
      if (unmounted) return;
      engine.scheduler.setPattern(walkPattern(latest.current.zones, latest.current.values));
      engine.scheduler.start();
      setOutputMuted(latest.current.muted);
      setState('playing');
    })().catch((err: unknown) => {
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
    void initStrudel().then((engine) => engine.scheduler.setPattern(walkPattern(zones, values)));
  }, [state, zones, values]);

  useEffect(() => {
    if (state === 'playing') setOutputMuted(muted);
  }, [state, muted]);

  return { state, error, inWalk };
}
