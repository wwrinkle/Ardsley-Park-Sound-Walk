// GPS in a browser, opt in: the web walker starts with the dot in the middle of the walk, and "Use my location" on the
// map switches it to the browser's location (docs/ARCHITECTURE.md, section 5.1). Browsers stop timers and audio when
// the screen locks or the tab is hidden, so following works only with the page open and the screen on: while it runs,
// a screen wake lock (where the browser has one) keeps the screen from locking. The phone apps are the walk with the
// screen locked (gps.ts).
import type { Fix } from '@ardsley-park-sound-walk/core';

// Off until the walker asks (requestLocation).
export const HAS_GPS = false;

export const CAN_ASK_GPS = typeof navigator !== 'undefined' && 'geolocation' in navigator;

function toFix({ coords, timestamp }: GeolocationPosition): Fix {
  return {
    position: [coords.longitude, coords.latitude],
    accuracyMeters: coords.accuracy,
    speedMs: coords.speed !== null && coords.speed >= 0 ? coords.speed : null,
    at: timestamp,
  };
}

function errorMessage(err: GeolocationPositionError): string {
  if (err.code === err.PERMISSION_DENIED) return 'location permission denied';
  if (err.code === err.POSITION_UNAVAILABLE) return 'location unavailable';
  return 'location timed out';
}

// One position, asking for permission first if needed. Rejects if it's refused or no position comes.
export function requestLocation(): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (!CAN_ASK_GPS) {
      reject(new Error('this browser has no location'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(toFix(p)),
      (err) => reject(new Error(errorMessage(err))),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 10_000 },
    );
  });
}

// Holds a screen wake lock until released. The browser drops the lock whenever the page is hidden, so it's taken
// again each time the page is shown.
function holdWakeLock(): () => void {
  const wakeLock = (navigator as Navigator & { wakeLock?: WakeLock }).wakeLock;
  if (!wakeLock) return () => {};
  let sentinel: WakeLockSentinel | null = null;
  let released = false;
  const acquire = () => {
    if (released || document.visibilityState !== 'visible') return;
    wakeLock.request('screen').then(
      (s) => {
        if (released) void s.release();
        else sentinel = s;
      },
      (err: unknown) => console.warn('[walker] wake lock refused', err),
    );
  };
  acquire();
  document.addEventListener('visibilitychange', acquire);
  return () => {
    released = true;
    document.removeEventListener('visibilitychange', acquire);
    void sentinel?.release();
  };
}

// Follows the browser's location, calling onFix with every fix, until the returned stop function is called.
export async function startGps(onFix: (fix: Fix) => void): Promise<() => Promise<void>> {
  if (!CAN_ASK_GPS) throw new Error('this browser has no location');
  const id = navigator.geolocation.watchPosition(
    (p) => onFix(toFix(p)),
    // A watch that times out keeps watching; the walk keeps the last fix meanwhile.
    (err) => console.warn('[walker] location error', errorMessage(err)),
    { enableHighAccuracy: true, maximumAge: 5_000 },
  );
  const releaseWakeLock = holdWakeLock();
  return async () => {
    navigator.geolocation.clearWatch(id);
    releaseWakeLock();
  };
}
