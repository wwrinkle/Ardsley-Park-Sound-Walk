// A level from the walker's distance to a point: 1 within `fullM`, falling by equal steps in dB down to `fadeDb` at
// `silentM`, and 0 from there on (or with no distance, before a fix or while the point isn't placed). For fading a
// zone's lines in as the walker nears one of its points.
export function distanceLevel(
  distanceM: number | null | undefined,
  fullM: number,
  silentM: number,
  fadeDb = -40,
): number {
  if (typeof distanceM !== 'number' || distanceM >= silentM) return 0;
  if (distanceM <= fullM) return 1;
  return 10 ** ((fadeDb * (distanceM - fullM)) / (silentM - fullM) / 20);
}
