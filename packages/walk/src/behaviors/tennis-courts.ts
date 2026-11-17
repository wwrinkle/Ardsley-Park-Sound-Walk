import benchesNoise from './noise/benches';
import { arrange, midiToFreq, n, noteToMidi, rand, silence, sine, stack } from '@strudel/core';
import type { Behavior, Pattern } from './types';
import { mini } from '@strudel/mini';

const ballSound = (pattern: Pattern, scale: Pattern | string) =>
  n(pattern).scale(scale).s('sine').penv(9.4).pdec(0.022).room(0.12).gain(rand.range(0.4, 0.7)).decay(0.015).sustain(0);

const ballLine = ballSound(
  mini('[0 4 7 10]@2 12 11@4.5 <7!3 ~>@0.5').slow(2),
  mini('Ab2:lydian@2 G2:phrygian D2:locrian').slow(8),
);
const netSound = (pattern: Pattern, scale: Pattern | string) =>
  n(pattern)
    .scale(scale)
    .s('white')
    .withValue((v: { note: any }) => {
      const midi = typeof v.note === 'string' ? noteToMidi(v.note) : v.note;
      return { ...v, bandf: midiToFreq(midi) };
    })
    .bpq(3.7)
    .gain(rand.range(0.4, 0.7))
    .room(sine.range(0.5, 0.2).slow(1.5))
    .decay(0.05)
    .sustain(0);
const netLine = netSound(mini('<[0 0@3]!7 [[0 | 0!8] 0@3]>').fast(4), 'Ab6:lydian');

const accordionSound = (pattern: Pattern, scale: Pattern | string) =>
  n(pattern).scale(scale).s('accordion').clip(1).gain(0.05).fast(2.2).room(0.2).lpf(1345).postgain(1.5);
const accordionAccompaniment = accordionSound(
  mini('<[0 [10, 12]!2] [0 [10, 12] [10, 11]]>'),
  mini('G3:aeolian D3:phrygian Eb3:lydian [D3:phrygian F3:mixolydian]').slow(8),
).clip(1);
const accordionMelody = accordionSound(mini('<7 7 6 [6@2 7] [8@2 9] 9 [8@2 9] [8@2 7]>'), 'G4:aeolian').clip(0.95);
// Meters per second.
const JOGGING_MS = 1.8;

const tennisCourts: Behavior = {
  id: 'tennis-courts',
  name: 'Tennis courts',
  description:
    'Both tennis courts, as one zone. A bed of noise under net and ball lines; above a brisk walk (1.8 m/s average), accordion lines instead.',
  sound: (context) => {
    // Above a brisk walk, averaged over the last few seconds (no speed, as on web, counts as walking).
    const jogging = (context.walk.avgSpeedMs ?? 0) > JOGGING_MS;
    return stack(
      // noise speed is unchanged
      benchesNoise,
      jogging
        ? arrange([2, silence], [8, stack(accordionAccompaniment, accordionMelody)])
        : arrange(
            [2, netLine],
            [8, stack(ballLine, netLine)],
            // adjust tempo of melodic lines only
          ).slow(1.65),
    );
  },
};

export default tennisCourts;
