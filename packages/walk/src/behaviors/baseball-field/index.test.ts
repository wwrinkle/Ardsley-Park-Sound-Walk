import { noteMidi } from '../../music/scale';
import {
  ARRANGEMENT_BARS,
  drift,
  hatBeat,
  hatCutoffHz,
  LINES,
  linesAt,
  organNotes,
  organStep,
  quarterDegree,
  TEMPO,
} from './pattern';

const midis = (...names: string[]) => names.map(noteMidi);
// A random that returns these rolls in turn.
const rolls =
  (...values: number[]) =>
  () =>
    values.shift()!;
// The notes of each quarter of `bar`, rolled with `random`.
const bar = (n: number, random = () => 0) =>
  [0, 1, 2, 3].map((q) => organStep(n * 4 + q, random).map((note) => note.midi));

test('the arrangement brings the lines in one at a time over 22 bars, then loops', () => {
  expect(ARRANGEMENT_BARS).toBe(22);
  expect([0, 1, 2, 5, 6, 9, 10, 13, 14, 21, 22, 24].map(linesAt)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 0, 1]);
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

test('every note the lines can play is in organNotes', () => {
  expect(organNotes()).toEqual(midis('C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'Bb3', 'C4', 'D4'));
});

test('the drifting lines move up to 0.07 bar off the beat, the third the other way', () => {
  expect(drift(0)).toBeCloseTo(0);
  expect(drift(4)).toBeCloseTo(0.07);
  expect(drift(12)).toBeCloseTo(-0.07);
  // The third line goes early as the others go late, a quarter as far, its swell four bars long.
  expect(LINES[2].shift(1)).toBeCloseTo(-0.07 / 4);
  expect(LINES[2].shift(3)).toBeCloseTo(0.07 / 4);
  // In bar 20 (all four lines), at 4 bars into the 16-bar swell plus a turn: the offsets in seconds.
  const offsets = organStep(20 * 4, () => 0).map((n) => n.offsetS);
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
