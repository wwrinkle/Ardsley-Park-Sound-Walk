// The baseball field's music, from a Strudel sketch (described here, built from scratch in Tone.js), at 115 BPM (the
// sketch's 150, slowed), its own tempo against the transport's 120 (music/tempo.ts). The sketch is the harmony at its
// farthest from home plate; at home plate every line is in F major.
//
//   const drift = sine.slow(16).range(-0.07, 0.07)
//   const lines = [
//     n("<0 -3 -2 -1>").scale("F:major").sound("gm_rock_organ:4").fast(4).clip(.96),
//     n("<2 0 0 1>").scale("Eb:major").sound("gm_rock_organ:4").fast(4).late(drift).clip(.96),
//     n("<4 2? 2? 3>").scale("A:major").sound("gm_rock_organ:4").late(drift.mul(-1)).clip(.96).fast(4),
//     n("<4 5 4 [2 | 4?]>").scale("B:major Bb:major".slow(8)).sound("gm_rock_organ:4").clip(.96).fast(4).late(drift)
//   ]
//   $: arrange([2, silence], [4, stack(...lines.slice(0, 1))], [4, stack(...lines.slice(0, 2))],
//              [4, stack(...lines.slice(0, 3))], [8, stack(...lines.slice(0, 4))]).postgain(.8)
//   $: s("bd*4").lpf(700).postgain(.7)
//   $: s("[hh [hh | hh*2]]*4").lpf(sine.seg(16).range(1000, 15000).slow(2.5)).room(.6)
//
// Four rock organ lines, each a figure of four quarter notes repeated every bar, held 0.96 of a quarter. They come in
// one at a time over a 22-bar arrangement that loops: 2 bars of silence, then one line for 4 bars, two for 4, three
// for 4, and all four for 8. The second and fourth lines drift late and early of the beat together, by up to 0.07
// bar over 16 bars; the third drifts the other way, a quarter as far over 4 bars (the sketch drifts it before
// speeding it up fourfold). The drift is read from the transport's bars, not from each section's own clock as
// Strudel's arrange does: it is a slow wobble either way. Under them throughout, a kick on every beat and a closed hat
// on every eighth, the off-beat one split into two sixteenths half the time, its low-pass sweeping from 1 to 15 kHz
// and back every 2.5 bars in sixteen steps.
//
// The keys follow the walker's distance from home plate. Within NEAR_M every line is in F major (from F3). Walking
// out, each line moves a semitone at a time toward its far key, getting there at FAR_M: the first stays in F, the
// second goes down to E♭, the third up to A, the fourth up to B. Only once the fourth is in B does it start the
// sketch's alternation, four bars of B major and four of B♭ major, over its eight-bar section.
import { noteMidi, scaleMidi } from '../../music/scale';
import { tempo } from '../../music/tempo';
import { wave } from '../../music/wave';

export const TEMPO = tempo(115);
// Every key is F major moved by some semitones.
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
  // Its keys at its farthest from home plate, in semitones from F: it moves toward the first, then plays each for
  // FAR_KEY_BARS bars of its section in turn.
  farKeys: readonly number[];
};

// Up to DRIFT bars late or early, over DRIFT_BARS bars: 0 at bar 0, going late first.
const DRIFT = 0.07;
const DRIFT_BARS = 16;
export const drift = (bars: number) => -DRIFT + 2 * DRIFT * wave(bars, DRIFT_BARS);

const F = noteMidi('F3');
const fromF = (note: string) => noteMidi(note) - F;

export const LINES: readonly Line[] = [
  { quarters: [0, -3, -2, -1], shift: () => 0, farKeys: [0] },
  { quarters: [2, 0, 0, 1], shift: drift, farKeys: [fromF('Eb3')] },
  { quarters: [4, { maybe: 2 }, { maybe: 2 }, 3], shift: (bars) => -drift(bars * 4) / 4, farKeys: [fromF('A3')] },
  { quarters: [4, 5, 4, { either: [2, { maybe: 4 }] }], shift: drift, farKeys: [fromF('B3'), fromF('Bb3')] },
];
export const FAR_KEY_BARS = 4;

// The arrangement: how many of the lines play in each section, in order.
export const SECTIONS: readonly { bars: number; lines: number }[] = [
  { bars: 2, lines: 0 },
  { bars: 4, lines: 1 },
  { bars: 4, lines: 2 },
  { bars: 4, lines: 3 },
  { bars: 8, lines: 4 },
];
export const ARRANGEMENT_BARS = SECTIONS.reduce((sum, s) => sum + s.bars, 0);

// The section of the transport's `bar` (of this tempo, counting from 0; the arrangement loops): how many lines play,
// and how many bars into the section it is.
export function sectionAt(bar: number): { lines: number; bar: number } {
  let inLoop = mod(bar, ARRANGEMENT_BARS);
  for (const section of SECTIONS) {
    if (inLoop < section.bars) return { lines: section.lines, bar: inLoop };
    inLoop -= section.bars;
  }
  return { lines: 0, bar: 0 };
}

// Where each line's key is between home plate and its far key: F major within NEAR_M (15 ft) of home plate, the far
// key from FAR_M, about 4 m short of the outfield's back edge.
export const NEAR_M = 4.572;
export const FAR_M = 60;
// How far past the middle between two semitones the walker must go before a line moves (KeyWalk).
export const HYSTERESIS_M = 3;

// How far from a point a line walks its key, and how firmly it holds it: from nearM it starts moving, by farM it
// has arrived, and it only moves once the walker is hysteresisM past the middle between two semitones, so the GPS's
// wander doesn't flip it back and forth. The softball field walks its keys the same way, over its own distances.
export type KeyWalk = { nearM: number; farM: number; hysteresisM: number };
const KEY_WALK: KeyWalk = { nearM: NEAR_M, farM: FAR_M, hysteresisM: HYSTERESIS_M };

// The most hysteresis, in semitones past the middle.
const MAX_HYSTERESIS = 0.4;

// How many semitones a line has moved toward its far key (`far`), at `distanceM` from home plate, given where it is
// now (`current`, or null to start). An unplaced home plate keeps it where it starts.
export function keyShift(
  far: number,
  distanceM: number | null | undefined,
  current: number | null = null,
  { nearM, farM, hysteresisM }: KeyWalk = KEY_WALK,
): number {
  if (distanceM == null || far === 0) return 0;
  const exact = Math.min(Math.max((distanceM - nearM) / (farM - nearM), 0), 1) * far;
  // Short of the next semitone: where a semitone is narrower than twice hysteresisM (many semitones over a short walk),
  // a full margin would never let the line take its last step.
  const margin = 0.5 + Math.min((hysteresisM / (farM - nearM)) * Math.abs(far), MAX_HYSTERESIS);
  // (`|| 0`: not -0, which a line moving down gets at home plate.)
  if (current === null || Math.abs(exact - current) > margin) return Math.round(exact) || 0;
  return current;
}

// The key a line plays in, in semitones from F, having moved `moved` toward its far key, in `sectionBar` (bars into
// its section): once it has reached its first far key, its far keys in turn.
export function lineKey(line: Line, moved: number, sectionBar: number): number {
  if (moved !== line.farKeys[0]) return moved;
  return line.farKeys[Math.floor(sectionBar / FAR_KEY_BARS) % line.farKeys.length];
}

// The degree a quarter plays, its chances rolled, or null for a rest.
export function quarterDegree(quarter: Quarter, random: () => number = Math.random): number | null {
  if (typeof quarter === 'number') return quarter;
  if ('maybe' in quarter) return random() < 0.5 ? quarter.maybe : null;
  return quarterDegree(quarter.either[random() < 0.5 ? 0 : 1], random);
}

export type OrganNote = { midi: number; offsetS: number };

// The organ notes of the transport's quarter `step` (of this tempo, counting from 0): each playing line's note, and
// how far from the beat it falls, in seconds. `moved`: how far each line has moved toward its far key (keyShift).
export function organStep(
  step: number,
  moved: readonly number[] = LINES.map(() => 0),
  random: () => number = Math.random,
): OrganNote[] {
  const section = sectionAt(Math.floor(step / 4));
  const notes: OrganNote[] = [];
  LINES.slice(0, section.lines).forEach((line, i) => {
    const degree = quarterDegree(line.quarters[mod(step, 4)], random);
    if (degree === null) return;
    notes.push({
      midi: scaleMidi(SCALE, degree) + lineKey(line, moved[i], section.bar),
      offsetS: TEMPO.bars(line.shift(step / 4)),
    });
  });
  return notes;
}

// Every degree a quarter can play.
const degreesOf = (quarter: Quarter): number[] =>
  typeof quarter === 'number' ? [quarter] : 'maybe' in quarter ? [quarter.maybe] : quarter.either.flatMap(degreesOf);

// Every key a line can play in: from F to its first far key, and its other far keys.
const keysOf = (line: Line): number[] => {
  const far = line.farKeys[0];
  const toward = Array.from({ length: Math.abs(far) + 1 }, (_, i) => i * Math.sign(far));
  return [...new Set([...toward, ...line.farKeys])];
};

export const organNotes = () =>
  [
    ...new Set(
      LINES.flatMap((l) =>
        l.quarters.flatMap(degreesOf).flatMap((d) => keysOf(l).map((key) => scaleMidi(SCALE, d) + key)),
      ),
    ),
  ].sort((a, b) => a - b);

// The hats of one beat: offsets from the beat, in beats. An eighth, then an eighth or two sixteenths.
export const hatBeat = (random: () => number = Math.random): number[] =>
  random() < 0.5 ? [0, 1 / 2] : [0, 1 / 2, 3 / 4];

// The hats' low-pass `bars` into the transport: a sine from 1 to 15 kHz and back every `sweepBars` (2.5 here), held
// for a sixteenth of that at a time.
const HAT_SWEEP_BARS = 2.5;
const HAT_SWEEP_STEPS = 16;
export const hatCutoffHz = (bars: number, sweepBars = HAT_SWEEP_BARS) =>
  1000 + 14000 * wave(Math.floor((bars / sweepBars) * HAT_SWEEP_STEPS + 1e-9) / HAT_SWEEP_STEPS, 1);
