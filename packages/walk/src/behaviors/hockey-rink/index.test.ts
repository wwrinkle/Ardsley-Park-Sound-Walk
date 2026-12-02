import { noteMidi } from '../../music/scale';
import hockeyRink, { themeLevel } from './index';
import { noiseGain, organNotes, SILENT_M, STEPS_PER_BAR, THEMES, themeNotesAt } from './pattern';

const theme = (id: string) => THEMES.find((t) => t.id === id)!;
const bar = (id: string, random = () => 0) =>
  Array.from({ length: STEPS_PER_BAR }, (_, step) => themeNotesAt(theme(id), step, random)).flatMap((notes, step) =>
    notes.map((n) => [step, n.midi]),
  );
const midi = noteMidi;

test('the zone registers a point for each theme', () => {
  expect(hockeyRink.points?.map((p) => p.id)).toEqual(THEMES.map((t) => t.id));
});

test('the themes play their figures', () => {
  expect(bar('rink-low-e')).toEqual([0, 6, 12, 18].map((s) => [s, midi('E3')]));
  expect(bar('rink-c-b')).toEqual([
    [0, midi('C4')],
    [6, midi('B3')],
    [9, midi('C4')],
    [12, midi('C4')],
    [18, midi('B3')],
    [21, midi('C4')],
  ]);
  expect(bar('rink-e-f').map(([, m]) => m)).toEqual(['E4', 'F4', 'E4', 'E4', 'F4', 'E4'].map(midi));
  expect(bar('rink-g-g-sharp').map(([, m]) => m)).toEqual(['G4', 'G#4', 'G4', 'G#4'].map(midi));
  expect(bar('rink-high-c')).toEqual([0, 4, 8, 12, 16, 20].map((s) => [s, midi('C5')]));
});

test("the B-A theme's A plays half the time", () => {
  expect(bar('rink-b-a', () => 0.2).map(([, m]) => m)).toEqual(['B3', 'A3', 'B3', 'A3'].map(midi));
  expect(bar('rink-b-a', () => 0.8).map(([, m]) => m)).toEqual(['B3', 'B3'].map(midi));
});

test('every theme note is in organNotes, and the steps carry on past the first bar', () => {
  const notes = new Set(organNotes());
  for (const t of THEMES) for (const n of t.notes) expect(notes.has(n.midi)).toBe(true);
  expect(themeNotesAt(theme('rink-low-e'), STEPS_PER_BAR * 7 + 6)).toHaveLength(1);
});

test('a theme is full near its point and silent from SILENT_M', () => {
  expect(themeLevel(2)).toBe(1);
  expect(themeLevel(SILENT_M)).toBe(0);
  expect(themeLevel(null)).toBe(0);
  expect(themeLevel(10)).toBeGreaterThan(0.1);
});

test('the noise sways from 0.3 to 0.5 over four bars', () => {
  expect(noiseGain(1)).toBeCloseTo(0.5);
  expect(noiseGain(3)).toBeCloseTo(0.3);
});
