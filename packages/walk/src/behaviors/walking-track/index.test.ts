import { noteMidi, scaleMidi } from '../../music/scale';
import walkingTrack from './index';
import {
  bass1,
  bass2,
  claps1,
  hats1,
  interstitial,
  kick1,
  kick3,
  leadLine1,
  leadLine2,
  piano1,
  piano3,
  ride1,
  smoothRandom,
  type TrackEvent,
} from './parts';
import { createLapSequence, INTERSTITIAL_BARS, LAP_THEMES, type Section, themePart } from './pattern';

const bars = (sequence: ReturnType<typeof createLapSequence>, count: number): Section[] =>
  Array.from({ length: count }, () => sequence.nextBar());
const interstitialBars = Array.from({ length: INTERSTITIAL_BARS }, (_, bar): Section => ({ kind: 'interstitial', bar }));
const theme = (index: number, from: number, count: number): Section[] =>
  Array.from({ length: count }, (_, i) => ({ kind: 'theme', theme: index, bar: from + i }));

// A random that returns these rolls in turn, then the last for ever.
const rolls = (...values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};
const always = (value: number) => () => value;
const at = (events: TrackEvent[]) => events.map((e) => e.at);
const midis = (events: TrackEvent[]) => events.map((e) => e.midi);

describe('the lap sequence', () => {
  test('entering on the first lap announces it, then plays the first theme from its start', () => {
    expect(bars(createLapSequence(0), 3)).toEqual([{ kind: 'announce', lap: 1 }, ...theme(0, 0, 2)]);
  });

  test('finishing the first and second laps plays the interstitial, then announces the next lap', () => {
    const sequence = createLapSequence(0);
    bars(sequence, 5);
    sequence.setLaps(1);
    expect(bars(sequence, INTERSTITIAL_BARS + 3)).toEqual([
      ...interstitialBars,
      { kind: 'announce', lap: 2 },
      ...theme(1, 0, 2),
    ]);
    sequence.setLaps(2);
    expect(bars(sequence, INTERSTITIAL_BARS + 2)).toEqual([
      ...interstitialBars,
      { kind: 'announce', lap: 3 },
      ...theme(2, 0, 1),
    ]);
  });

  test('from the fourth lap the third theme carries on', () => {
    const sequence = createLapSequence(2);
    bars(sequence, 4);
    sequence.setLaps(3);
    sequence.setLaps(4);
    expect(bars(sequence, 2)).toEqual(theme(2, 3, 2));
    // Entering past the third lap: no announcement.
    expect(createLapSequence(5).nextBar()).toEqual({ kind: 'theme', theme: 2, bar: 0 });
  });

  test('a count going down changes the theme at the next bar', () => {
    const sequence = createLapSequence(2);
    bars(sequence, 3);
    sequence.setLaps(0);
    expect(sequence.nextBar()).toEqual({ kind: 'theme', theme: 0, bar: 0 });
  });
});

test('a theme plays its parts in turn, then holds its last', () => {
  const [lap1, , lap3] = LAP_THEMES;
  expect(themePart(lap1, 0)).toEqual({ part: lap1.parts[0][1], bar: 0 });
  expect(themePart(lap1, 3)).toEqual({ part: lap1.parts[1][1], bar: 1 });
  expect(themePart(lap1, 15)).toEqual({ part: lap1.parts[4][1], bar: 3 });
  expect(themePart(lap1, 20)).toEqual({ part: lap1.parts[4][1], bar: 8 });
  // Lap three: section 2 for 8 bars, hats for 2, then section 2 from its first bar.
  expect(themePart(lap3, 9).part).toBe(lap3.parts[1][1]);
  expect(themePart(lap3, 10)).toEqual({ part: lap3.parts[2][1], bar: 0 });
  expect(themePart(lap3, 40)).toEqual({ part: lap3.parts[2][1], bar: 30 });
});

describe('the parts', () => {
  test('the interstitial: kicks on the last three of six steps, G♭ A♭ B♭ D♭ B♭ A♭ on bird tweet and sitar', () => {
    const events = interstitial(0, Math.random);
    expect(at(events.filter((e) => e.voice === 'kick'))).toEqual([3 / 6, 4 / 6, 5 / 6]);
    expect(midis(events.filter((e) => e.voice === 'sitar'))).toEqual(
      ['Gb4', 'Ab4', 'Bb4', 'Db5', 'Bb4', 'Ab4'].map(noteMidi),
    );
    expect(events.filter((e) => e.voice === 'bird')).toHaveLength(6);
  });

  test('kick1 is a flam on each half bar', () => {
    expect(at(kick1(0, Math.random))).toEqual([0, 0.5 / 51, 0.5, 0.5 + 0.5 / 51]);
  });

  test('hats1 plays three or six a half bar', () => {
    expect(hats1(0, always(0))).toHaveLength(6);
    // Six and six, the rare extra never coming up.
    expect(hats1(0, always(0.9))).toHaveLength(12);
    // The six, with every extra.
    expect(hats1(0, rolls(0.9, 0, 0, 0, 0, 0, 0, 0.9, 0.9))).toHaveLength(12 + 6);
  });

  test('ride1 rides every sixth, with ride and tambourine between half the time', () => {
    expect(ride1(0, always(0.9))).toHaveLength(6);
    const busy = ride1(0, always(0));
    expect(busy.filter((e) => e.voice === 'tambourine')).toHaveLength(6);
    expect(busy.filter((e) => e.voice === 'ride')).toHaveLength(12);
  });

  test('piano1 is six steps in G♭3 major, with its choices', () => {
    const gb3 = (d: number) => scaleMidi('gb3:major', d);
    expect(midis(piano1(0, always(0)))).toEqual([0, 1, 2, 4, 5, 2].map(gb3));
    expect(midis(piano1(0, always(0.9)))).toEqual([0, 1, 1, 2, 4, 5, 4, 2].map(gb3));
  });

  test('piano3 arpeggiates its chord shapes, four a bar over eight bars', () => {
    const gb4 = (d: number) => scaleMidi('gb4:major', d);
    expect(midis(piano3(0, Math.random))).toEqual([0, 0, 0, 0].flatMap(() => [-3, 0, 2].map(gb4)));
    expect(midis(piano3(2, Math.random)).slice(0, 3)).toEqual([-3, -1, 2].map(gb4));
    expect(midis(piano3(8, Math.random))).toEqual(midis(piano3(0, Math.random)));
  });

  test('the basses', () => {
    const gb2 = (d: number) => scaleMidi('gb2:major', d);
    expect(midis(bass1(1, Math.random))).toEqual(Array(5).fill(gb2(2)));
    expect(at(bass1(0, Math.random))).toEqual([0, 1 / 4, 1 / 2, 1 / 2 + 1 / 6, 1 / 2 + 2 / 6]);
    expect(midis(bass2(7, Math.random))).toEqual([-3, -3, 1, 2].map(gb2));
    expect(bass2(0, Math.random)).toHaveLength(6);
  });

  test('claps1: a clap each third, sometimes more', () => {
    expect(at(claps1(0, always(0)))).toEqual([0, 1 / 3, 2 / 3]);
    expect(claps1(0, rolls(0.9, 0, 0, 0))).toHaveLength(3 + 2);
  });

  test('kick3: six a bar, every third full', () => {
    expect(kick3(0, Math.random).map((e) => e.gain)).toEqual([2.8, 2.8, 4, 2.8, 2.8, 4]);
  });

  test('leadLine1: twelve a bar, three in ten left out, degrees 0 to 6', () => {
    expect(leadLine1(0, always(0))).toHaveLength(0);
    const events = leadLine1(0, always(0.5));
    expect(events).toHaveLength(12);
    const eb5 = Array.from({ length: 7 }, (_, d) => scaleMidi('eb5:minor:pentatonic', d));
    for (const e of events) expect(eb5).toContain(e.midi);
  });

  test('smoothRandom stays from 0 to 1 and meets itself at the bar lines', () => {
    for (let t = 0; t < 20; t += 0.05) {
      expect(smoothRandom(t)).toBeGreaterThanOrEqual(0);
      expect(smoothRandom(t)).toBeLessThan(1);
    }
    expect(smoothRandom(3 - 1e-9)).toBeCloseTo(smoothRandom(3), 6);
  });

  test('leadLine2: three lines of 24 notes a bar, the scale changing every 4 bars', () => {
    // Each line's last choices: one chord ([5, 6]) in the second, single notes otherwise.
    expect(leadLine2(0, always(0.99))).toHaveLength(3 * 24 + 4);
    expect(midis(leadLine2(0, always(0))).slice(0, 2)).toEqual([0, 2].map((d) => scaleMidi('bb4:phrygian', d)));
    expect(midis(leadLine2(8, always(0)))[0]).toBe(scaleMidi('ab4:dorian', 0));
  });
});

test('the zone ships the lap voice and every note its parts play', () => {
  const samples = walkingTrack.samples!();
  expect(samples.lap_voice).toEqual(['lap_1', 'lap_2', 'lap_3']);
  expect(samples.sitar).toEqual(['Gb4', 'Ab4', 'Bb4', 'Db5'].map(noteMidi));
  expect(samples.bird_tweet).toEqual(samples.sitar);
  expect(samples.piano).toEqual(expect.arrayContaining(['Gb3', 'Bb3', 'Bb4'].map(noteMidi)));
  expect(samples.lead_voice!.length).toBeGreaterThan(5);
});
