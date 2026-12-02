import { noteMidi } from '../../music/scale';
import walkingTrack from './index';
import { createLapSequence, INTERSTITIAL_BARS, interstitialNotes, type Section } from './pattern';

const bars = (sequence: ReturnType<typeof createLapSequence>, count: number): Section[] =>
  Array.from({ length: count }, () => sequence.nextBar());

const interstitial = Array.from({ length: INTERSTITIAL_BARS }, (): Section => ({ kind: 'interstitial' }));

test('entering on the first lap announces it, then plays the first theme', () => {
  expect(bars(createLapSequence(0), 3)).toEqual([
    { kind: 'announce', lap: 1 },
    { kind: 'theme', theme: 0 },
    { kind: 'theme', theme: 0 },
  ]);
});

test('finishing the first and second laps plays the interstitial, then announces the next lap', () => {
  const sequence = createLapSequence(0);
  bars(sequence, 2);
  sequence.setLaps(1);
  expect(bars(sequence, INTERSTITIAL_BARS + 2)).toEqual([
    ...interstitial,
    { kind: 'announce', lap: 2 },
    { kind: 'theme', theme: 1 },
  ]);
  sequence.setLaps(2);
  expect(bars(sequence, INTERSTITIAL_BARS + 2)).toEqual([
    ...interstitial,
    { kind: 'announce', lap: 3 },
    { kind: 'theme', theme: 2 },
  ]);
});

test('from the fourth lap the third theme keeps playing', () => {
  const sequence = createLapSequence(2);
  bars(sequence, 1);
  sequence.setLaps(3);
  sequence.setLaps(4);
  expect(bars(sequence, 2)).toEqual([
    { kind: 'theme', theme: 2 },
    { kind: 'theme', theme: 2 },
  ]);
  // Entering past the third lap: no announcement.
  expect(createLapSequence(5).nextBar()).toEqual({ kind: 'theme', theme: 2 });
});

test('a count that repeats changes nothing', () => {
  const sequence = createLapSequence(1);
  bars(sequence, 1);
  sequence.setLaps(1);
  expect(sequence.nextBar()).toEqual({ kind: 'theme', theme: 1 });
});

test('the interstitial walks G♭ major: G♭ A♭ B♭ D♭ B♭ A♭', () => {
  expect(interstitialNotes()).toEqual(['Gb4', 'Ab4', 'Bb4', 'Db5', 'Bb4', 'Ab4'].map(noteMidi));
});

test('the zone ships the lap voice and the interstitial notes', () => {
  const samples = walkingTrack.samples!();
  expect(samples.lap_voice).toEqual(['lap_1', 'lap_2', 'lap_3']);
  expect(samples.sitar).toEqual(['Gb4', 'Ab4', 'Bb4', 'Db5'].map(noteMidi));
  expect(samples.bird_tweet).toEqual(samples.sitar);
});
