// The Library Box theme, ported from a Strudel sketch: a harpsichord melody built over 70 bars from one cell, a
// harpsichord bass, pulses of brown noise and a ride, at 110 BPM. What plays each step is worked out here; index.ts
// schedules it and voices.ts plays it.
import { scaleMidi } from '../../music/scale';
import { tempo } from '../../music/tempo';
import { wave } from '../../music/wave';

export const THEME = tempo(110);
export const EIGHTH_S = THEME.barS / 8;
// Each harpsichord note holds for this much of its step.
const CLIP = 0.98;

const mod = (n: number, m: number) => ((n % m) + m) % m;

// The theme follows the walker's distance from Library Box: full within FULL_M, fading by equal steps in dB down to
// FADE_DB at SILENT_M, and silent from there (or without a distance).
const FULL_M = 5;
const SILENT_M = 50;
const FADE_DB = -40;

export function themeLevel(distanceM: number | null | undefined): number {
  if (typeof distanceM !== 'number' || distanceM >= SILENT_M) return 0;
  if (distanceM <= FULL_M) return 1;
  return 10 ** ((FADE_DB * (distanceM - FULL_M)) / (SILENT_M - FULL_M) / 20);
}

// The melody, in G major from G4. The cell is a bar of eighths; the pickup is one eighth at the end of a bar.
export const MELODY_SCALE = 'G4:ionian';
export const CELL = [2, 1, 2, 4, 2, 1, 2, 4];
const PICKUP = [null, null, null, null, null, null, null, 1];

export type Section = {
  bars: number;
  // What the section's even bars play (the odd bars play the cell): nothing or the pickup. A silent section plays
  // neither.
  play: 'silent' | 'rest-cell' | 'pickup-cell';
  // The chance each note plays.
  keep: number;
  // Now and then a note that plays is lifted: moved up this many degrees, or, with several, replaced by one note that
  // many degrees up for each (a chord).
  lift?: number | readonly number[];
  // The chance a note that plays is lifted. Without one, it follows a slow wave (liftWave).
  liftChance?: number;
  // Degrees every note is moved up, after any lift.
  transpose?: number;
};

export const SECTIONS: readonly Section[] = [
  { bars: 4, play: 'silent', keep: 0 },
  { bars: 6, play: 'rest-cell', keep: 0.2 },
  { bars: 10, play: 'rest-cell', keep: 0.75 },
  { bars: 20, play: 'rest-cell', keep: 0.9, lift: [0, 2], liftChance: 0.7 },
  { bars: 20, play: 'pickup-cell', keep: 0.95, lift: [0, 2, 4], liftChance: 0.8 },
  { bars: 10, play: 'pickup-cell', keep: 0.95, lift: [2, 4, 7], liftChance: 0.85 },
];
// A section's lift as a list of degrees: none without one.
export const liftsOf = (section: Section): readonly number[] =>
  section.lift === undefined ? [] : typeof section.lift === 'number' ? [section.lift] : section.lift;

export const MELODY_BARS = SECTIONS.reduce((sum, s) => sum + s.bars, 0);

// The chance of a lift in a section without a liftChance, `eighth` eighths into it: a wave four bars long between 0.1
// and 0.9, held for a quarter bar at a time.
const liftWave = (eighth: number) => 0.1 + 0.8 * wave(Math.floor(eighth / 2) / 4, 4);

// Where the melody sits in the stereo field, from 0 (left) to 1 (right), at the melody's eighth `step` on the
// transport: a wave four bars long, held for a quarter bar at a time.
export const melodyPan = (step: number) => wave(Math.floor(step / 2) / 4, 4);

// The MIDI notes the melody plays at its eighth `step` on the transport (looping every MELODY_BARS bars): none, one, or
// several for a chord.
export function melodyStep(step: number, random: () => number = Math.random): number[] {
  let bar = mod(Math.floor(step / 8), MELODY_BARS);
  const slot = mod(step, 8);
  let index = 0;
  while (bar >= SECTIONS[index].bars) bar -= SECTIONS[index++].bars;
  const section = SECTIONS[index];
  if (section.play === 'silent') return [];
  const degree = bar % 2 === 1 ? CELL[slot] : section.play === 'pickup-cell' ? PICKUP[slot] : null;
  if (degree === null) return [];
  if (random() >= section.keep) return [];
  const lifts = liftsOf(section);
  const lifted = lifts.length > 0 && random() < (section.liftChance ?? liftWave(bar * 8 + slot));
  return (lifted ? lifts.map((lift) => degree + lift) : [degree]).map((d) =>
    scaleMidi(MELODY_SCALE, d + (section.transpose ?? 0)),
  );
}

// Every note the melody can play.
export function melodyNotes(): number[] {
  const notes = new Set<number>();
  for (const section of SECTIONS) {
    if (section.play === 'silent') continue;
    const base = section.play === 'pickup-cell' ? [...CELL, 1] : CELL;
    for (const degree of base) {
      for (const lift of [0, ...liftsOf(section)])
        notes.add(scaleMidi(MELODY_SCALE, degree + lift + (section.transpose ?? 0)));
    }
  }
  return [...notes].sort((a, b) => a - b);
}

// The bass: the root and fifth of each bar's scale, in quarters, with the second half of every other bar in eighths.
// [first half, second half] of each of its ten bars.
const BASS_SCALES: readonly (readonly [string, string])[] = [
  ['g2:ionian', 'g2:ionian'],
  ['g2:ionian', 'g2:ionian'],
  ['c2:lydian', 'd2:mixolydian'],
  ['c2:lydian', 'd2:mixolydian'],
  ['g2:ionian', 'g2:ionian'],
  ['g2:ionian', 'g2:ionian'],
  ['c2:lydian', 'd2:mixolydian'],
  ['c2:lydian', 'd2:mixolydian'],
  ['e2:aeolian', 'e2:aeolian'],
  ['c2:lydian', 'd2:mixolydian'],
];
export const BASS_BARS = BASS_SCALES.length;

// The bass's Tone.Part events over its ten bars.
export const bassEvents = () =>
  BASS_SCALES.flatMap((halves, bar) =>
    halves.flatMap((scale, half) => {
      const eighths = bar % 2 === 1 && half === 1;
      const degrees = eighths ? [0, 4, 0, 4] : [0, 4];
      const stepS = THEME.barS / 2 / degrees.length;
      return degrees.map((degree, i) => ({
        time: (bar + half / 2) * THEME.barS + i * stepS,
        midi: scaleMidi(scale, degree),
        holdS: stepS * CLIP,
      }));
    }),
  );

export const melodyHoldS = EIGHTH_S * CLIP;

// The brown noise pulses: one at the top of each bar, an eighth long, and from bar 10 of every 20, a second on the
// last eighth half the time. Offsets into the bar, in seconds.
export function brownHits(bar: number, random: () => number = Math.random): number[] {
  return mod(bar, 20) >= 10 && random() < 0.5 ? [0, 7 * EIGHTH_S] : [0];
}

// The ride: eighths, with the last beat of the bar in triplets three times in ten. [offset into the bar in seconds,
// pan from 0 (left) to 1 (right)].
export function rideHits(random: () => number = Math.random): [number, number][] {
  const positions = [0, 1, 2, 3, 4, 5].map((e) => e / 8);
  if (random() < 0.7) positions.push(6 / 8, 7 / 8);
  else positions.push(3 / 4, 3 / 4 + 1 / 12, 3 / 4 + 2 / 12);
  return positions.map((p) => [p * THEME.barS, ridePan(p)]);
}

// The ride's pan, `position` bars in: a wave sixteen to the bar, held for a sixteenth of its period. The eighths fall
// on its center; the triplets swing right, then left.
export const ridePan = (position: number) => wave(mod(Math.floor(position * 256 + 1e-9), 16) / 16, 1);
