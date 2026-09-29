// The walker's position (docs/ARCHITECTURE.md, section 5.1): GPS on native, or the pin, which is the only source on web
// and the simulate mode on native. Everything downstream (zone levels, distances, weather) takes the position from
// here and doesn't know which source it came from.
import { useEffect, useRef, useState } from 'react';
import { shouldUseFix, type Fix, type LngLat } from '@sound-walk/core';
import type { PositionSource } from '@sound-walk/walk';
import { HAS_GPS, startGps } from './gps';

export { HAS_GPS };

export type PositionState = {
  // Null until GPS has its first fix.
  position: LngLat | null;
  // The GPS fix in use, with its accuracy; null for the pin.
  fix: Fix | null;
  error: string | null;
};

export function usePosition(source: PositionSource, pin: LngLat): PositionState {
  const [fix, setFix] = useState<Fix | null>(null);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Fix | null>(null);

  useEffect(() => {
    if (source !== 'gps') return;
    let stop: (() => Promise<void>) | null = null;
    let cancelled = false;
    startGps((next) => {
      if (!shouldUseFix(next, current.current)) return;
      current.current = next;
      setFix(next);
      setError(null);
    })
      .then((s) => {
        if (cancelled) void s();
        else stop = s;
      })
      .catch((err) => {
        console.warn('[walker] gps failed', err);
        if (!cancelled) setError(String((err as Error)?.message ?? err));
      });
    return () => {
      cancelled = true;
      void stop?.();
    };
  }, [source]);

  if (source === 'pin') return { position: pin, fix: null, error: null };
  return { position: fix?.position ?? null, fix, error };
}
