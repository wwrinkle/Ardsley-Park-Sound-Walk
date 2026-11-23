import { nearestRecording, sampleKeyToMidi } from './samples';

test('sample keys are notes, with s for sharp', () => {
  expect(sampleKeyToMidi('c4')).toBe(60);
  expect(sampleKeyToMidi('as3')).toBe(58);
  expect(sampleKeyToMidi('fs5')).toBe(78);
  expect(() => sampleKeyToMidi('zz')).toThrow();
});

test('plays the nearest recording, repitched, and the first of a tie', () => {
  expect(nearestRecording([60, 72], 60)).toEqual({ index: 0, rate: 1 });
  expect(nearestRecording([60, 72], 70).index).toBe(1);
  expect(nearestRecording([60, 72], 70).rate).toBeCloseTo(2 ** (-2 / 12));
  expect(nearestRecording([60, 72], 66).index).toBe(0);
});
