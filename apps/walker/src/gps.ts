// GPS on native, through a background location task so fixes keep coming with the screen locked: iOS needs the
// `location` background mode (with allowsBackgroundLocationUpdates, which only the task sets), Android a location
// foreground service. Both work with "while using the app" permission, as long as updates start while the app is open.
// The task must be defined when the bundle loads, before the app mounts, so this module defines it on import.
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import type { Fix } from '@ardsley-park-sound-walk/core';

const TASK = 'ardsley-park-sound-walk-position';

const listeners = new Set<(fix: Fix) => void>();

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  if (error) {
    console.warn('[walker] gps task error', error.message);
    return;
  }
  for (const { coords, timestamp } of data?.locations ?? []) {
    const fix: Fix = {
      position: [coords.longitude, coords.latitude],
      accuracyMeters: coords.accuracy,
      speedMs: coords.speed !== null && coords.speed >= 0 ? coords.speed : null,
      at: timestamp,
    };
    listeners.forEach((listener) => listener(fix));
  }
});

// Starts GPS and calls onFix with every fix until the returned stop function is called. Rejects if permission is
// denied or location services are off.
export async function startGps(onFix: (fix: Fix) => void): Promise<() => Promise<void>> {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) throw new Error('location permission denied');
  listeners.add(onFix);
  try {
    // A leftover task (say, from before a JS reload) would keep its old options.
    if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
    await Location.startLocationUpdatesAsync(TASK, {
      accuracy: Location.Accuracy.BestForNavigation,
      timeInterval: 1000,
      distanceInterval: 0,
      activityType: Location.ActivityType.Fitness,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'Ardsley Park Sound Walk',
        notificationBody: 'Following your walk',
        killServiceOnDestroy: true,
      },
    });
  } catch (err) {
    listeners.delete(onFix);
    throw err;
  }
  return async () => {
    listeners.delete(onFix);
    if (listeners.size === 0 && (await Location.hasStartedLocationUpdatesAsync(TASK))) {
      await Location.stopLocationUpdatesAsync(TASK);
    }
  };
}

// On from the start; the web walker has it off until asked (gps.web.ts).
export const HAS_GPS = true;
export const CAN_ASK_GPS = false;

// Web only: native asks for permission in startGps.
export async function requestLocation(): Promise<Fix> {
  throw new Error('requestLocation is web only');
}
