// A slow sine wave from 0 to 1, `period` bars long, read `bars` into the arrangement: 0.5 at bar 0, rising.
export const wave = (bars: number, period: number): number => 0.5 + 0.5 * Math.sin((2 * Math.PI * bars) / period);
