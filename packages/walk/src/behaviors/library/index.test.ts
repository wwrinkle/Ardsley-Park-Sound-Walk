import { noteMidi } from '../../music/scale';
import library from './index';
import { bassEvents, brownHits, MELODY_BARS, melodyStep, ridePan, rideHits, THEME, themeLevel } from './theme';

// A seeded random, so the bars are the same every run.
function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

const always = () => 0;
const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const midis = (...names: string[]) => names.map(noteMidi);

test('the melody is silent for 4 bars, then plays the cell on every other bar', () => {
  for (let step = 0; step < 4 * 8; step++) expect(melodyStep(step, always)).toEqual([]);
  // Bar 4 is the second section's first bar, a rest; bar 5 plays the cell (B4 A4 B4 D5 twice).
  for (let step = 4 * 8; step < 5 * 8; step++) expect(melodyStep(step, always)).toEqual([]);
  const cell = Array.from({ length: 8 }, (_, slot) => melodyStep(5 * 8 + slot, always)).flat();
  expect(cell).toEqual(midis('B4', 'A4', 'B4', 'D5', 'B4', 'A4', 'B4', 'D5'));
});

test('lifts a third, then into a third and an octave, then an octave higher', () => {
  // random() always 0: every note lifted and kept. Bar 21 is the lift-a-third section's second bar.
  expect(melodyStep(21 * 8, always)).toEqual(midis('D5'));
  // Bar 40 starts the chord section on a pickup: A4 lifted to C5 and A5, on the last eighth.
  expect(melodyStep(40 * 8 + 6, always)).toEqual([]);
  expect(melodyStep(40 * 8 + 7, always)).toEqual(midis('C5', 'A5'));
  // The last section moves everything up an octave.
  expect(melodyStep(60 * 8 + 7, always)).toEqual(midis('C6', 'A6'));
  // And the arrangement loops.
  expect(melodyStep((MELODY_BARS + 5) * 8, always)).toEqual(midis('B4'));
});

test('lists every note it can play', () => {
  const listed = new Set(library.samples!().harpsichord);
  const random = seeded(1);
  for (let step = 0; step < 3 * MELODY_BARS * 8; step++) {
    for (const midi of melodyStep(step, random)) expect(listed.has(midi)).toBe(true);
  }
  for (const e of bassEvents()) expect(listed.has(e.midi)).toBe(true);
});

test('the bass: root and fifth, the second half of odd bars in eighths', () => {
  const events = bassEvents();
  const bar = (n: number) =>
    events.filter((e) => e.time >= n * THEME.barS - 1e-9 && e.time < (n + 1) * THEME.barS - 1e-9);
  expect(bar(0).map((e) => e.midi)).toEqual(midis('G2', 'D3', 'G2', 'D3'));
  expect(bar(3).map((e) => e.midi)).toEqual(midis('C2', 'G2', 'D2', 'A2', 'D2', 'A2'));
  expect(bar(8).map((e) => e.midi)).toEqual(midis('E2', 'B2', 'E2', 'B2'));
  expect(bar(9).map((e) => e.midi)).toEqual(midis('C2', 'G2', 'D2', 'A2', 'D2', 'A2'));
  expect(events.length).toBe(5 * 4 + 5 * 6);
});

test('brown pulses: one a bar, a second on the last eighth only from bar 10 of 20', () => {
  expect(brownHits(3, always)).toEqual([0]);
  expect(brownHits(13, always)).toHaveLength(2);
  expect(brownHits(13, () => 0.9)).toEqual([0]);
});

test('the ride: eighths center, triplets swing right then left', () => {
  expect(
    rideHits(always)
      .map(([, pan]) => pan)
      .every((pan) => close(pan, 0.5)),
  ).toBe(true);
  const triplets = rideHits(() => 0.9);
  expect(triplets).toHaveLength(9);
  expect(close(ridePan(0.75), 0.5)).toBe(true);
  expect(ridePan(0.75 + 1 / 12)).toBeGreaterThan(0.9);
  expect(ridePan(0.75 + 2 / 12)).toBeLessThan(0.2);
});

test('the theme fades in toward Library Box', () => {
  expect(themeLevel(null)).toBe(0);
  expect(themeLevel(60)).toBe(0);
  expect(themeLevel(50)).toBe(0);
  expect(themeLevel(49.9)).toBeCloseTo(0.01, 2);
  expect(themeLevel(27.5)).toBeCloseTo(0.1, 5);
  expect(themeLevel(5)).toBe(1);
  expect(themeLevel(0)).toBe(1);
});
