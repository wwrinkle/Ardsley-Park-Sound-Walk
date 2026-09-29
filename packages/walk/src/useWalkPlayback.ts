// Plays the walk by itself (docs/ARCHITECTURE.md, section 5.1), in the walker and the admin. Playback can't start from
// the background on iOS or Android, so the scheduler starts as soon as the walker opens and never stops: outside every
// zone it plays silence (walkPattern), and the music comes in when the position (GPS or the dragged dot) enters a zone.
// Web does the same, after its Start screen. The pattern is rebuilt when the values change, and in the admin when a
// zone or point is edited.
import { useEffect, useRef, useState } from 'react';
import { initStrudel, loadDefaultSamples } from 'rn-strudel';
import type { DistancePoint, Zone } from '@sound-walk/core';
import { walkPattern } from './playback';
import type { WalkValues } from './values';

export type PlaybackState = 'starting' | 'playing' | 'failed';

export function useWalkPlayback(zones: Zone[], points: DistancePoint[], values: WalkValues) {
  const inWalk = zones.some((zone) => (values.zones[zone.id] ?? 0) > 0);
  const [state, setState] = useState<PlaybackState>('starting');
  const [error, setError] = useState<string | null>(null);
  const latest = useRef({ zones, points, values });
  useEffect(() => {
    latest.current = { zones, points, values };
  }, [zones, points, values]);

  useEffect(() => {
    let unmounted = false;
    void (async () => {
      const engine = await initStrudel();
      await loadDefaultSamples();
      if (unmounted) return;
      const { zones: z, points: p, values: v } = latest.current;
      engine.scheduler.setPattern(walkPattern(z, p, v));
      engine.scheduler.start();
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
    void initStrudel().then((engine) => engine.scheduler.setPattern(walkPattern(zones, points, values)));
  }, [state, zones, points, values]);

  return { state, error, inWalk };
}
