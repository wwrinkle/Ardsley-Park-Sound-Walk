// Plays the walk by itself (docs/ARCHITECTURE.md, section 5.1): the music starts when the walker's position (GPS or the
// dragged dot) is in a playing zone, and stops when it's in none. While playing, the pattern follows the values.
import { useEffect, useRef, useState } from 'react';
import { initStrudel, loadDefaultSamples } from 'rn-strudel';
import type { Zone } from '@sound-walk/core';
import { walkPattern, type WalkValues } from '@sound-walk/walk';

export type PlaybackState = 'stopped' | 'starting' | 'playing';

export function useWalkPlayback(zones: Zone[], values: WalkValues) {
  const inWalk = zones.some((zone) => (values.zones[zone.id] ?? 0) > 0);
  const [state, setState] = useState<PlaybackState>('stopped');
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(values);
  useEffect(() => {
    latest.current = values;
  }, [values]);
  // Starts and stops run one after another, so a quick exit and re-entry can't interleave them.
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (!inWalk) return;
    let left = false;
    const run = (op: () => Promise<void>) => {
      queue.current = queue.current.then(op).catch((err: unknown) => {
        setError(String((err as Error)?.message ?? err));
        setState('stopped');
      });
    };
    run(async () => {
      if (left) return;
      setError(null);
      setState('starting');
      const engine = await initStrudel();
      await loadDefaultSamples();
      if (left) return;
      engine.scheduler.setPattern(walkPattern(zones, latest.current));
      engine.scheduler.start();
      setState('playing');
    });
    return () => {
      left = true;
      run(async () => {
        (await initStrudel()).scheduler.stop();
        setState('stopped');
      });
    };
  }, [inWalk, zones]);

  // Zones starting, stopping and changing level while playing.
  useEffect(() => {
    if (state !== 'playing') return;
    void initStrudel().then((engine) => engine.scheduler.setPattern(walkPattern(zones, values)));
  }, [state, zones, values]);

  return { state, error, inWalk };
}
