// The baseball field's music, from a Strudel sketch (described here, built from scratch in Tone.js), at 150 BPM, its
// own tempo against the transport's 120 (music/tempo.ts): a bar is 1.6 s.
//
//   const drift = sine.slow(16).range(-0.07, 0.07)
//   const lines = [
//     n("<0 -3 -2 -1>").scale("F:major").sound("gm_rock_organ:4").fast(4).clip(.96),
//     n("<2 0 0 1>").scale("F:major").sound("gm_rock_organ:4").fast(4).late(drift).clip(.96),
//     n("<4 2? 2? 3>").scale("F:major").sound("gm_rock_organ:4").late(drift.mul(-1)).clip(.96).fast(4),
//     n("<4 5 4 [2 | 4?]>").scale("F:major").sound("gm_rock_organ:4").clip(.96).fast(4).late(drift),
//   ]
//   $: arrange([2, silence], [4, stack(...lines.slice(0, 1))], [4, stack(...lines.slice(0, 2))],
//              [4, stack(...lines.slice(0, 3))], [8, stack(...lines.slice(0, 4))]).postgain(.8)
//   $: s("bd*4").lpf(700).postgain(.7)
//   $: s("[hh [hh | hh*2]]*4").lpf(sine.seg(16).range(1000, 15000).slow(2.5)).room(.6)
//
// Four rock organ lines in F major, each a figure of four quarter notes repeated every bar, held 0.96 of a quarter.
// They come in one at a time over a 22-bar arrangement that loops: 2 bars of silence, then one line for 4 bars, two
// for 4, three for 4, and all four for 8. The second and fourth lines drift late and early of the beat together, by
// up to 0.07 bar over 16 bars; the third drifts the other way, a quarter as far over 4 bars (the sketch drifts it
// before speeding it up fourfold). The drift is read from the transport's bars, not from each section's own clock as
// Strudel's arrange does: it is a slow wobble either way. Under them throughout, a kick on every beat and a closed hat
// on every eighth, the off-beat one split into two sixteenths half the time, its low-pass sweeping from 1 to 15 kHz
// and back every 2.5 bars in sixteen steps.
import { scaleMidi } from '../../music/scale';
import { tempo } from '../../music/tempo';
import { wave } from '../../music/wave';

export const TEMPO = tempo(122);
export const SCALE = 'F3:major';
// How much of its quarter an organ note holds.
export const CLIP = 0.96;

const mod = (n: number, m: number) => ((n % m) + m) % m;

// A quarter of a line: a scale degree, a degree played only half the time, or one of two choices, each half the time.
export type Quarter = number | { maybe: number } | { either: readonly [Quarter, Quarter] };

export type Line = {
  quarters: readonly [Quarter, Quarter, Quarter, Quarter];
  // How late it plays `bars` into the transport, in bars: early when negative.
  shift: (bars: number) => number;
};

// Up to DRIFT bars late or early, over DRIFT_BARS bars: 0 at bar 0, going late first.
const DRIFT = 0.07;
const DRIFT_BARS = 16;
export const drift = (bars: number) => -DRIFT + 2 * DRIFT * wave(bars, DRIFT_BARS);

export const LINES: readonly Line[] = [
  { quarters: [0, -3, -2, -1], shift: () => 0 },
  { quarters: [2, 0, 0, 1], shift: drift },
  { quarters: [4, { maybe: 2 }, { maybe: 2 }, 3], shift: (bars) => -drift(bars * 4) / 4 },
  { quarters: [4, 5, 4, { either: [2, { maybe: 4 }] }], shift: drift },
];

// The arrangement: how many of the lines play in each section, in order.
export const SECTIONS: readonly { bars: number; lines: number }[] = [
  { bars: 2, lines: 0 },
  { bars: 4, lines: 1 },
  { bars: 4, lines: 2 },
  { bars: 4, lines: 3 },
  { bars: 8, lines: 4 },
];
export const ARRANGEMENT_BARS = SECTIONS.reduce((sum, s) => sum + s.bars, 0);

// How many lines play in the transport's `bar` (of this tempo, counting from 0; the arrangement loops).
export function linesAt(bar: number): number {
  let inLoop = mod(bar, ARRANGEMENT_BARS);
  for (const section of SECTIONS) {
    if (inLoop < section.bars) return section.lines;
    inLoop -= section.bars;
  }
  return 0;
}

// The degree a quarter plays, its chances rolled, or null for a rest.
export function quarterDegree(quarter: Quarter, random: () => number = Math.random): number | null {
  if (typeof quarter === 'number') return quarter;
  if ('maybe' in quarter) return random() < 0.5 ? quarter.maybe : null;
  return quarterDegree(quarter.either[random() < 0.5 ? 0 : 1], random);
}

export type OrganNote = { midi: number; offsetS: number };

// The organ notes of the transport's quarter `step` (of this tempo, counting from 0): each playing line's note, and
// how far from the beat it falls, in seconds.
export function organStep(step: number, random: () => number = Math.random): OrganNote[] {
  const bar = Math.floor(step / 4);
  const notes: OrganNote[] = [];
  LINES.slice(0, linesAt(bar)).forEach((line) => {
    const degree = quarterDegree(line.quarters[mod(step, 4)], random);
    if (degree !== null) notes.push({ midi: scaleMidi(SCALE, degree), offsetS: TEMPO.bars(line.shift(step / 4)) });
  });
  return notes;
}

// Every degree a quarter can play.
const degreesOf = (quarter: Quarter): number[] =>
  typeof quarter === 'number' ? [quarter] : 'maybe' in quarter ? [quarter.maybe] : quarter.either.flatMap(degreesOf);

export const organNotes = () =>
  [...new Set(LINES.flatMap((l) => l.quarters.flatMap(degreesOf)).map((d) => scaleMidi(SCALE, d)))].sort(
    (a, b) => a - b,
  );

// The hats of one beat: offsets from the beat, in beats. An eighth, then an eighth or two sixteenths.
export const hatBeat = (random: () => number = Math.random): number[] =>
  random() < 0.5 ? [0, 1 / 2] : [0, 1 / 2, 3 / 4];

// The hats' low-pass `bars` into the transport: a sine from 1 to 15 kHz and back every 2.5 bars, held for a sixteenth
// of that at a time.
const HAT_SWEEP_BARS = 2.5;
const HAT_SWEEP_STEPS = 16;
export const hatCutoffHz = (bars: number) =>
  1000 + 14000 * wave(Math.floor((bars / HAT_SWEEP_BARS) * HAT_SWEEP_STEPS + 1e-9) / HAT_SWEEP_STEPS, 1);
