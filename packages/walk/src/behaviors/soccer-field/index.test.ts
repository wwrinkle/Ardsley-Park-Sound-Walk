import { noteMidi } from '../../music/scale';
import soccerField, { goalLevel } from './index';
import { FULL_M, NOISE_LINES, noiseBursts, SILENT_M } from './pattern';

test('the goals are full within 15 ft of either one, fading in from 30 ft, silent in the middle', () => {
  expect(goalLevel([FULL_M - 0.1, 50])).toEqual({ level: 1, goal: 0 });
  expect(goalLevel([50, 2])).toEqual({ level: 1, goal: 1 });
  expect(goalLevel([SILENT_M, 50]).level).toBe(0);
  expect(goalLevel([50, 50]).level).toBe(0);
  expect(goalLevel([null, undefined]).level).toBe(0);
  const between = goalLevel([(FULL_M + SILENT_M) / 2, null]).level;
  expect(between).toBeGreaterThan(0);
  expect(between).toBeLessThan(1);
});

test('a noise line plays each of its bursts with its chance', () => {
  const [, six] = NOISE_LINES;
  expect(noiseBursts(six, () => 0)).toEqual([0, 1, 2, 3, 4, 5].map((i) => i / 6));
  expect(noiseBursts(six, () => 0.6)).toEqual([]);
  expect(noiseBursts(six, () => 0.59)).toHaveLength(6);
});

test('the goals drone a half step apart: A2 and B♭2, on the organ and bass', () => {
  const drones = ['A2', 'Bb2'].map(noteMidi);
  expect(soccerField.samples!()).toEqual({ rock_organ: drones, electric_bass_pick: drones });
  expect(soccerField.points!.map((p) => p.id)).toEqual(['soccer-goal-east', 'soccer-goal-west']);
});
