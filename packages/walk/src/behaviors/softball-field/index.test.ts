import { noteMidi } from '../../music/scale';
import { TEMPO as BASEBALL_TEMPO } from '../baseball-field/pattern';
import { FAR_M, hatBeatRight, keyShift, LINES, NEAR_M, organNotes, organStep, TEMPO } from './pattern';
import softballField, { HOME_PLATE } from './index';

const midis = (...names: string[]) => names.map(noteMidi);
// The notes of beat `step`, as [midi, at, length], every chance taken.
const beat = (step: number, moved = [0, 0, 0, 0], random = () => 0.99) =>
  organStep(step, moved, random).map((n) => [n.midi, n.at, n.length]);
// Each line moved all the way to A♭.
const far = LINES.map((l) => 0 - l.homeKey); // (0 -: not -0 for the first line.)

test("the softball field plays at the baseball field's tempo", () => {
  expect(TEMPO).toBe(BASEBALL_TEMPO);
});

test('at home plate the lines play the figures in their first keys', () => {
  // Bar 14 (beat 56) has all four lines; random() 0.99 plays three of the third line's notes, all of them.
  expect(beat(56).map(([midi]) => midi)).toEqual(midis('Bb3', 'Bb3', 'Ab4', 'Ab4', 'Ab4', 'Bb4'));
  expect(beat(57).map(([midi]) => midi)).toEqual(midis('C4', 'Ab3', 'Bb3', 'G3', 'A3', 'Ab4', 'Ab4', 'Ab4', 'D5'));
  expect(beat(58).map(([midi]) => midi)).toEqual(midis('Bb3', 'Bb3', 'G3', 'A3', 'Ab4', 'Ab4', 'Ab4', 'C5', 'D5'));
  // The first line's second beat: an eighth, then two sixteenths.
  expect(beat(57).slice(0, 3)).toEqual([
    [noteMidi('C4'), 0, 0.5],
    [noteMidi('Ab3'), 0.5, 0.25],
    [noteMidi('Bb3'), 0.75, 0.25],
  ]);
  // The third line: two notes a beat, or three, each left out a quarter of the time.
  expect(LINES[2].beat(0, () => 0.3).map((h) => h.at)).toEqual([0, 0.5]);
  expect(LINES[2].beat(0, () => 0.1)).toEqual([]);
});

test('far from home plate every line is in A♭ major from A♭3', () => {
  expect(beat(57, far).map(([midi]) => midi)).toEqual(
    midis('C4', 'Ab3', 'Bb3', 'Eb4', 'F4', 'Ab3', 'Ab3', 'Ab3', 'C4'),
  );
});

test('each line moves a semitone at a time from its home key to A♭ at FAR_M', () => {
  expect(LINES.map((l) => l.homeKey)).toEqual([0, -8, 12, 14]);
  for (const [i, line] of LINES.entries()) {
    expect(keyShift(line, NEAR_M)).toBe(0);
    expect(keyShift(line, FAR_M)).toBe(far[i]);
    expect(keyShift(line, null)).toBe(0);
    let moved = 0;
    for (let d = 0; d <= FAR_M + 5; d += 0.5) {
      const next = keyShift(line, d, moved);
      expect(Math.abs(next - moved)).toBeLessThanOrEqual(1);
      moved = next;
    }
    expect(moved).toBe(far[i]);
  }
});

test('every note the lines can play is in organNotes', () => {
  const notes = new Set(organNotes());
  for (let k = 0; k <= 14; k++) {
    const moved = far.map((f) => Math.sign(f) * Math.min(k, Math.abs(f)));
    for (let step = 0; step < 88; step++) for (const [midi] of beat(step, moved)) expect(notes.has(midi)).toBe(true);
  }
});

test('the right hats play the off-beat eighth: a rest, or one to four hats across it', () => {
  expect(hatBeatRight(() => 0)).toEqual([]);
  expect(hatBeatRight(() => 0.3)).toEqual([0.5]);
  expect(hatBeatRight(() => 0.5)).toEqual([0.5, 0.75]);
  expect(hatBeatRight(() => 0.7)).toEqual([0.5, 0.5 + 1 / 6, 0.5 + 2 / 6]);
  expect(hatBeatRight(() => 0.99)).toEqual([0.5, 0.625, 0.75, 0.875]);
});

test('the zone registers home plate', () => {
  expect(softballField.points?.map((p) => p.id)).toEqual([HOME_PLATE]);
});
