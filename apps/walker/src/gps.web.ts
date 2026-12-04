// The web walker has no GPS: the position is always the pin (docs/ARCHITECTURE.md, section 5.1).
import type { Fix } from '@ardsley-park-sound-walk/core';

export async function startGps(_onFix: (fix: Fix) => void): Promise<() => Promise<void>> {
  throw new Error('no GPS on web');
}

export const HAS_GPS = false;
