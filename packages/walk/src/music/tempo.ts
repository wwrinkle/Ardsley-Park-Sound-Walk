// The walk's one transport: 120 BPM in 4/4, so a bar ('1m') is 2 s. Every zone shares it, and several play at once
// (the edges fade, and the noise beds keep in step with it), so no zone changes its tempo. A zone with a tempo of its
// own lays its notes out in seconds from barSeconds(its BPM) instead, starting at 0 on the transport like any line.
export const TRANSPORT_BPM = 120;
export const BEATS_PER_BAR = 4;

// How long a bar of 4/4 lasts at `bpm`, in seconds: 2 s at the transport's 120 BPM.
export const barSeconds = (bpm: number): number => (60 / bpm) * BEATS_PER_BAR;

// A zone's own tempo, laid against the transport's: everything a zone with its own BPM needs to lay its notes out in
// the transport's seconds.
export type Tempo = {
  bpm: number;
  // How many of the transport's bars one of this tempo's bars lasts: 120 / 72 ≈ 1.67 at 72 BPM.
  ratio: number;
  // A bar, a beat and a sixteenth at this tempo, in seconds.
  barS: number;
  beatS: number;
  sixteenthS: number;
  // `n` of this tempo's bars, in seconds.
  bars: (n: number) => number;
  // A time on the transport, in seconds, in this tempo's bars (fractional).
  barsAt: (seconds: number) => number;
};

export function tempo(bpm: number): Tempo {
  const barS = barSeconds(bpm);
  return {
    bpm,
    ratio: TRANSPORT_BPM / bpm,
    barS,
    beatS: barS / BEATS_PER_BAR,
    sixteenthS: barS / (BEATS_PER_BAR * 4),
    bars: (n) => n * barS,
    barsAt: (seconds) => seconds / barS,
  };
}
