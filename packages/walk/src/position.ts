// Where the walker's position comes from: GPS (native), or the pin (the only source on web, the simulate mode on
// native). GPS wanders, so zone edges get a dead band for it (useZoneLevels); the pin is exact.
export type PositionSource = 'gps' | 'pin';
