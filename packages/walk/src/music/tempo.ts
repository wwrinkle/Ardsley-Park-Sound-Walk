// The walk's one transport: 120 BPM in 4/4, so a bar ('1m') is 2 s. Every zone shares it, and several play at once
// (the edges fade, and the noise beds keep in step with it), so no zone changes its tempo. A zone with a tempo of its
// own lays its notes out in seconds from barSeconds(its BPM) instead, starting at 0 on the transport like any line.
export const TRANSPORT_BPM = 120;
export const BEATS_PER_BAR = 4;

// How long a bar of 4/4 lasts at `bpm`, in seconds: 2 s at the transport's 120 BPM.
export const barSeconds = (bpm: number): number => (60 / bpm) * BEATS_PER_BAR;
