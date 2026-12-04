// The GPS fix in use on native (docs/ARCHITECTURE.md, section 5.1), after shouldUseFix drops poor fixes. Web has no
// GPS: the fix stays null and the position is the pin (an override in useWalk from @ardsley-park-sound-walk/walk).
import { useEffect, useRef, useState } from 'react';
import { shouldUseFix, type Fix } from '@ardsley-park-sound-walk/core';
import { HAS_GPS, startGps } from './gps';

export { HAS_GPS };

export function useGps(): { fix: Fix | null; error: string | null } {
  const [fix, setFix] = useState<Fix | null>(null);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Fix | null>(null);

  useEffect(() => {
    if (!HAS_GPS) return;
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
  }, []);

  return { fix, error };
}
