import { CLICKS_PER_S, crackleSamples } from '../../noise/crackle';
import { noteMidi, scaleMidi } from '../../music/scale';
import { crackleLevel, THEME_M, TRACK_LEVEL } from './index';
import {
  dulcimerBar,
  dulcimerCutoffHz,
  recorderBar,
  recorderBits,
  recorderDegree,
  recorderNotes,
  recorderRestChance,
  recorderScale,
} from './theme';

// A seeded random, so the loop is the same every run.
function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

test('the crackle loop has about CLICKS_PER_S clicks a second, peaking at 0.8', () => {
  const rate = 8000;
  const { starts, samples } = crackleSamples(rate, seeded(1));
  const seconds = samples.length / rate;
  expect(starts.length / seconds).toBeGreaterThan(CLICKS_PER_S * 0.7);
  expect(starts.length / seconds).toBeLessThan(CLICKS_PER_S * 1.3);
  expect(Math.max(...samples.map(Math.abs))).toBeCloseTo(0.8);
});

test('the crackle is uniform through the woods, lowered on the track, silent within 15 ft of Darkest Point', () => {
  expect(crackleLevel(50, 0)).toBe(1);
  expect(crackleLevel(null, 0)).toBe(1);
  expect(crackleLevel(50, 1)).toBeCloseTo(TRACK_LEVEL);
  expect(crackleLevel(50, 0.5)).toBeCloseTo((1 + TRACK_LEVEL) / 2);
  expect(crackleLevel(THEME_M - 0.1, 0)).toBe(0);
  expect(crackleLevel(THEME_M - 0.1, 1)).toBe(0);
  expect(crackleLevel(THEME_M, 0)).toBe(1);
});

const always = (value: number) => () => value;
const midis = (notes: { midi: number }[]) => notes.map((n) => n.midi);

test('the dulcimer: 0 or 1 by the bar, then 5 or 4 or 4 and 5, then 7, or 8 or 7 and 8 on odd bars', () => {
  const d3 = (names: string[]) => names.map(noteMidi);
  expect(midis(dulcimerBar(0, always(0)))).toEqual(d3(['D3', 'B3', 'D4']));
  expect(midis(dulcimerBar(1, always(0)))).toEqual(d3(['E3', 'B3', 'E4']));
  expect(midis(dulcimerBar(1, always(0.9)))).toEqual(d3(['E3', 'A3', 'B3', 'D4', 'E4']));
  expect(dulcimerBar(0, always(0)).map((n) => n.at)).toEqual([0, 1 / 3, 2 / 3]);
});

test("the dulcimer's low-pass moves from 1 to 2 kHz over three bars, in steps", () => {
  expect(dulcimerCutoffHz(0)).toBeCloseTo(1500);
  expect(dulcimerCutoffHz(0.3)).toBeCloseTo(1500);
  expect(dulcimerCutoffHz(0.75)).toBeCloseTo(1000 + 1000 * (0.5 + 0.5 * Math.sin((2 * Math.PI * 0.75) / 3)));
  for (let t = 0; t < 6; t += 0.1) {
    expect(dulcimerCutoffHz(t)).toBeGreaterThanOrEqual(1000);
    expect(dulcimerCutoffHz(t)).toBeLessThanOrEqual(2000);
  }
});

test('the recorder starts every two bars on its added note, and stays from -3 to 9', () => {
  for (const added of [0, 2, 4]) expect(recorderDegree(0, added)).toBe(added);
  expect(recorderDegree(8, 2)).toBe(2);
  for (let u = 0; u < 64; u += 0.5)
    for (const added of [0, 2, 4]) {
      expect(recorderDegree(u, added)).toBeGreaterThanOrEqual(-3);
      expect(recorderDegree(u, added)).toBeLessThanOrEqual(9);
    }
});

test('the recorder: eight notes a bar, D3 major for eight bars then D4, with rests and crush from the sines', () => {
  const notes = recorderBar(0, always(0.99));
  expect(notes).toHaveLength(8);
  expect(notes[0].midi).toBe(scaleMidi('d3:major', 4));
  expect(recorderScale(7)).toBe('d3:major');
  expect(recorderScale(8)).toBe('d4:major');
  expect(recorderBar(0, always(0))).toHaveLength(0);
  expect(recorderRestChance(0)).toBeCloseTo(0.45);
  expect(recorderBits(0)).toBeCloseTo(6);
  expect(recorderBits(0.5)).toBeCloseTo(7);
  for (let bar = 0; bar < 32; bar++)
    for (const n of recorderBar(bar, always(0.99))) expect(recorderNotes()).toContain(n.midi);
});
