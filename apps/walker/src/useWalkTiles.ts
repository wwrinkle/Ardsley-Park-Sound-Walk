// Resolves the bundled walk-data/map.pmtiles to a pmtiles:// URL for SoundMap. On Android release, expo-asset copies
// it out of the APK into the cache directory and returns a file:// path; on web it's served over http.
import { useEffect, useState } from 'react';
import { Asset } from 'expo-asset';

export function useWalkTiles(): { url: string | null; error: string | null } {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    // Set when the effect is cleaned up (unmount, or StrictMode's dev-only remount), so a load that finishes late
    // doesn't set state on a component that's gone or overwrite the newer run's result.
    let cancelled = false;
    (async () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro asset import
        const asset = Asset.fromModule(require('../../../walk-data/map.pmtiles'));
        await asset.downloadAsync();
        const uri = asset.localUri ?? asset.uri;
        if (cancelled) return;
        console.log('[walker] tiles at', uri);
        setUrl(`pmtiles://${uri}`);
      } catch (err) {
        if (cancelled) return;
        console.warn('[walker] tiles failed to load', err);
        setError(String((err as Error)?.message ?? err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return { url, error };
}
