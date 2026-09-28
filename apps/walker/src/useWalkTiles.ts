// Resolves the bundled walk-data/map.pmtiles to a pmtiles:// URL for SoundMap. On Android release, expo-asset copies
// it out of the APK into the cache directory and returns a file:// path; on web it's served over http.
import { useEffect, useState } from 'react';
import { Asset } from 'expo-asset';

export function useWalkTiles(): { url: string | null; error: string | null } {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro asset import
        const asset = Asset.fromModule(require('../../../walk-data/map.pmtiles'));
        await asset.downloadAsync();
        const uri = asset.localUri ?? asset.uri;
        console.log('[walker] tiles at', uri);
        setUrl(`pmtiles://${uri}`);
      } catch (err) {
        console.warn('[walker] tiles failed to load', err);
        setError(String((err as Error)?.message ?? err));
      }
    })();
  }, []);
  return { url, error };
}
