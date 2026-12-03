import { noteMidi } from '../../music/scale';
import {
  ARRANGEMENT_BARS,
  drift,
  hatBeat,
  hatCutoffHz,
  FAR_M,
  keyShift,
  LINES,
  NEAR_M,
  organNotes,
  organStep,
  quarterDegree,
  sectionAt,
  TEMPO,
} from './pattern';
import baseballField, { HOME_PLATE } from './index';

const midis = (...names: string[]) => names.map(noteMidi);
// A random that returns these rolls in turn.
const rolls =
  (...values: number[]) =>
  () =>
    values.shift()!;
// The notes of each quarter of `bar`, rolled with `random`.
const bar = (n: number, random = () => 0, moved = [0, 0, 0, 0]) =>
  [0, 1, 2, 3].map((q) => organStep(n * 4 + q, moved, random).map((note) => note.midi));
// Each line moved all the way to its far key.
const far = LINES.map((l) => l.farKeys[0]);

test('the arrangement brings the lines in one at a time over 22 bars, then loops', () => {
  expect(ARRANGEMENT_BARS).toBe(22);
  expect([0, 1, 2, 5, 6, 9, 10, 13, 14, 21, 22, 24].map((b) => sectionAt(b).lines)).toEqual([
    0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 0, 1,
  ]);
  expect(bar(0)).toEqual([[], [], [], []]);
});

test('the lines play their figures in F major from F3', () => {
  // Bar 14 has all four lines; random() 0 plays every maybe and takes the first of each choice.
  expect(bar(14)).toEqual([
    midis('F3', 'A3', 'C4', 'C4'),
    midis('C3', 'F3', 'A3', 'D4'),
    midis('D3', 'F3', 'A3', 'C4'),
    midis('E3', 'G3', 'Bb3', 'A3'),
  ]);
  // random() 0.9 leaves out the maybes, and takes the last quarter's second choice, itself left out.
  expect(bar(14, () => 0.9)).toEqual([
    midis('F3', 'A3', 'C4', 'C4'),
    midis('C3', 'F3', 'D4'),
    midis('D3', 'F3', 'C4'),
    midis('E3', 'G3', 'Bb3'),
  ]);
  // The second choice, kept.
  expect(quarterDegree(LINES[3].quarters[3], rolls(0.9, 0.2))).toBe(4);
});

test('far from home plate the lines play in F, E♭, A, and B then B♭ major', () => {
  // Bar 14 is the first of the last section: the fourth line in B major for four bars, then B♭ major for four.
  expect(bar(14, () => 0, far)).toEqual([
    midis('F3', 'G3', 'E4', 'F#4'),
    midis('C3', 'Eb3', 'C#4', 'G#4'),
    midis('D3', 'Eb3', 'C#4', 'F#4'),
    midis('E3', 'F3', 'D4', 'D#4'),
  ]);
  expect(bar(18, () => 0, far).map((notes) => notes[3])).toEqual(midis('F4', 'G4', 'F4', 'D4'));
  // Not yet in B, the fourth line keeps to the key it has reached.
  expect(bar(18, () => 0, [0, -2, 4, 5]).map((notes) => notes[3])).toEqual(midis('F4', 'G4', 'F4', 'D4'));
  expect(bar(14, () => 0, [0, -2, 4, 3]).map((notes) => notes[3])).toEqual(midis('Eb4', 'F4', 'Eb4', 'C4'));
});

test('each line moves a semitone at a time from F at home plate to its far key at FAR_M', () => {
  for (const line of LINES) {
    const target = line.farKeys[0];
    expect(keyShift(target, NEAR_M)).toBe(0);
    expect(keyShift(target, 1)).toBe(0);
    expect(keyShift(target, FAR_M)).toBe(target);
    expect(keyShift(target, 200)).toBe(target);
    expect(keyShift(target, null)).toBe(0);
    // Walking out, it never skips a semitone.
    let moved = 0;
    for (let d = 0; d <= FAR_M + 5; d += 0.5) {
      const next = keyShift(target, d, moved);
      expect(Math.abs(next - moved)).toBeLessThanOrEqual(1);
      moved = next;
    }
    expect(moved).toBe(target);
  }
});

test("a line holds its key against the GPS's wander at a semitone's edge", () => {
  // The fourth line (+6 over 55 m) is halfway between F♯ and G (1.5 semitones) about 18.4 m out.
  const edge = NEAR_M + (1.5 / 6) * (FAR_M - NEAR_M);
  expect(keyShift(6, edge + 1, 1)).toBe(1);
  expect(keyShift(6, edge + 1, 2)).toBe(2);
  expect(keyShift(6, edge + 4, 1)).toBe(2);
  expect(keyShift(6, edge - 4, 2)).toBe(1);
});

test('every note the lines can play is in organNotes', () => {
  const notes = new Set(organNotes());
  for (let b = 0; b < 22; b++)
    for (const moved of [0, 1, 2, 3, 4, 5, 6].map((k) => far.map((f) => Math.sign(f) * Math.min(k, Math.abs(f)))))
      for (const random of [() => 0, () => 0.9])
        for (const quarter of bar(b, random, moved)) for (const midi of quarter) expect(notes.has(midi)).toBe(true);
});

test('the zone registers home plate', () => {
  expect(baseballField.points?.map((p) => p.id)).toEqual([HOME_PLATE]);
});

test('the drifting lines move up to 0.07 bar off the beat, the third the other way', () => {
  expect(drift(0)).toBeCloseTo(0);
  expect(drift(4)).toBeCloseTo(0.07);
  expect(drift(12)).toBeCloseTo(-0.07);
  // The third line goes early as the others go late, a quarter as far, its swell four bars long.
  expect(LINES[2].shift(1)).toBeCloseTo(-0.07 / 4);
  expect(LINES[2].shift(3)).toBeCloseTo(0.07 / 4);
  // In bar 20 (all four lines), at 4 bars into the 16-bar swell plus a turn: the offsets in seconds.
  const offsets = organStep(20 * 4, undefined, () => 0).map((n) => n.offsetS);
  expect(offsets[0]).toBe(0);
  expect(offsets[1]).toBeCloseTo(TEMPO.bars(LINES[1].shift(20)));
  expect(offsets[3]).toBe(offsets[1]);
});

test('the hats play eighths, the off-beat split in two half the time, under a sweeping low-pass', () => {
  expect(hatBeat(() => 0.2)).toEqual([0, 1 / 2]);
  expect(hatBeat(() => 0.8)).toEqual([0, 1 / 2, 3 / 4]);
  expect(hatCutoffHz(0)).toBeCloseTo(8000);
  expect(hatCutoffHz(2.5 / 4)).toBeCloseTo(15000);
  expect(hatCutoffHz(2.5 * 0.75)).toBeCloseTo(1000);
  expect(hatCutoffHz(2.5 + 0.01)).toBeCloseTo(8000);
});
