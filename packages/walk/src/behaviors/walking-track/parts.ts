// The walking track's parts, from the Strudel sketch in ideas.txt (described here, built from scratch in Tone.js). A
// Strudel cycle is one of the track's bars (130 BPM, pattern.ts). Each part gives a bar's events: when each starts and
// how long it lasts, in bars, and its gain (the sketch's). `|` in the sketch (one of these, at random), `?` (maybe)
// and perlin are rolled afresh each bar with `random`.
//
// The sketch's drums are a Roland JD-990's samples (bank jd990), which have no license; they're synthesized here
// (noise/): the kick for bd, the closed hat for misc:8, the ride for rd, the open hat for the tambourine (tb), the
// clap for cp.
import { scaleMidi } from '../../music/scale';

export type Voice =
  | 'kick'
  | 'hat'
  | 'ride'
  | 'tambourine'
  | 'clap'
  | 'noise'
  | 'piano'
  // The third section's piano: low-passed, into a room.
  | 'pianoPad'
  | 'bass'
  | 'lead'
  | 'saw'
  | 'bird'
  | 'sitar';

export type TrackEvent = { voice: Voice; at: number; length: number; gain: number; midi?: number };
export type Part = (bar: number, random: () => number) => TrackEvent[];

const hit = (voice: Voice, at: number, gain = 1, length = 0): TrackEvent => ({ voice, at, length, gain });
const note = (voice: Voice, midi: number, at: number, length: number, gain = 1): TrackEvent => ({
  voice,
  midi,
  at,
  length,
  gain,
});
const pick = <T>(random: () => number, options: readonly T[]): T => options[Math.floor(random() * options.length)];
// `?`: kept half the time, or with `chance`.
const maybe = (random: () => number, chance = 0.5) => random() < chance;
// The bar's `count` equal steps, from 0.
const steps = (count: number) => Array.from({ length: count }, (_, i) => i);

// s("bd:1, [~ bd:2@50]").fast(2): a kick on each half bar, and a second just after it (a fifty-first of the half
// later), a flam.
export const kick1: Part = () => [0, 0.5].flatMap((half) => [hit('kick', half), hit('kick', half + 0.5 / 51)]);

// s("[misc:8*3 | [misc:8 misc:8?0.95]*6]").fast(2): each half bar, either three hats or six, each of the six with a
// rare (1 in 20) one after it.
export const hats1: Part = (_bar, random) =>
  [0, 0.5].flatMap((half) =>
    maybe(random)
      ? steps(3).map((i) => hit('hat', half + i / 6))
      : steps(6).flatMap((i) => {
          const at = half + i / 12;
          return maybe(random, 0.05) ? [hit('hat', at), hit('hat', at + 1 / 24)] : [hit('hat', at)];
        }),
  );

// s("[rd [rd, tb]?]*3").fast(2): a ride on every sixth of the bar, and half the time a ride and the tambourine
// together on the twelfth after it.
export const ride1: Part = (_bar, random) =>
  steps(6).flatMap((i) => {
    const at = i / 6;
    return maybe(random)
      ? [hit('ride', at), hit('ride', at + 1 / 12), hit('tambourine', at + 1 / 12)]
      : [hit('ride', at)];
  });

// s("pink").gain(sine.range(0.7, 3).late(.25)): pink noise the length of the bar. Strudel reads the sine at the
// bar's start, a quarter of the way back into its cycle, where it's at its lowest: the gain is 0.7 every bar.
export const noise1 =
  (gain = 0.7): Part =>
  () => [hit('noise', 0, gain, 1)];

// n("0 1 [2 | [1, 2]] 4 [5 | [5 4]] 2").scale("Gb:major").sound("gm_piano:4"): six steps a bar in G♭3 major, the
// third a 2 or the chord 1 and 2, the fifth a 5 or two eighths, 5 then 4.
export const piano1: Part = (_bar, random) => {
  const at = (degree: number, step: number, length = 1 / 6) =>
    note('piano', scaleMidi('gb3:major', degree), step / 6, length);
  return [
    at(0, 0),
    at(1, 1),
    ...(maybe(random) ? [at(2, 2)] : [at(1, 2), at(2, 2)]),
    at(4, 3),
    ...(maybe(random) ? [at(5, 4)] : [at(5, 4, 1 / 12), at(4, 4.5, 1 / 12)]),
    at(2, 5),
  ];
};

// n("0 2 4 2".add("0, 7")).scale("Bb:minor").sound("gm_piano:0"): quarter notes in B♭3 minor, each with the degree
// seven up (its octave).
export const piano2: Part = () =>
  [0, 2, 4, 2].flatMap((degree, i) =>
    [degree, degree + 7].map((d) => note('piano', scaleMidi('bb3:minor', d), i / 4, 1 / 4)),
  );

// piano3: a quarter-bar arpeggio of three triplets in G♭4 major, the sketch's two pianos (one here) at gain 2,
// low-passed at 1.2 kHz into a room, each note held 1.5 times its length. 32 quarters, one chord shape after
// another, over 8 bars.
const PIANO3_SHAPES: readonly (readonly [readonly number[], number])[] = [
  [[-3, 0, 2], 8],
  [[-3, -1, 2], 4],
  [[-3, -1, 1], 4],
  [[-3, -2, 0], 8],
  [[-4, -2, 0], 4],
  [[-3, -1, 1], 4],
];
const PIANO3_QUARTERS = PIANO3_SHAPES.flatMap(([shape, times]) => Array.from({ length: times }, () => shape));
export const piano3: Part = (bar) =>
  steps(4).flatMap((quarter) =>
    PIANO3_QUARTERS[(bar * 4 + quarter) % PIANO3_QUARTERS.length].map((degree, i) =>
      note('pianoPad', scaleMidi('gb4:major', degree), quarter / 4 + i / 12, 1.5 / 12, 2),
    ),
  );

// A bass note of the triangle synth in G♭2 major, held 0.85 of its length.
const bass = (degree: number, at: number, length: number, gain: number) =>
  note('bass', scaleMidi('gb2:major', degree), at, length * 0.85, gain);

// n("<3 2 -1 0>").scale("Gb2:major").sound("tri").struct("x*2 x*3").gain(2): a degree a bar, 3 2 -1 0 over four
// bars, played twice in the first half and three times in the second.
export const bass1: Part = (bar) => {
  const degree = [3, 2, -1, 0][bar % 4];
  return [
    ...steps(2).map((i) => bass(degree, i / 4, 1 / 4, 2)),
    ...steps(3).map((i) => bass(degree, 0.5 + i / 6, 1 / 6, 2)),
  ];
};

// bass2, a bar each over 8 bars, gain 2.5: 0 six times (two bars), -1 twice then three times (two bars), -2 the same
// (two), -4 six times, and -3 twice, then a rest, 1 and 2 in triplets.
const twoThenThree = (degree: number): (readonly [number, number, number])[] => [
  [degree, 0, 1 / 4],
  [degree, 1 / 4, 1 / 4],
  [degree, 1 / 2, 1 / 6],
  [degree, 2 / 3, 1 / 6],
  [degree, 5 / 6, 1 / 6],
];
const sixOf = (degree: number): (readonly [number, number, number])[] =>
  steps(6).map((i) => [degree, i / 6, 1 / 6] as const);
const BASS2_BARS: readonly (readonly (readonly [degree: number, at: number, length: number])[])[] = [
  sixOf(0),
  sixOf(0),
  twoThenThree(-1),
  twoThenThree(-1),
  twoThenThree(-2),
  twoThenThree(-2),
  sixOf(-4),
  [
    [-3, 0, 1 / 4],
    [-3, 1 / 4, 1 / 4],
    [1, 2 / 3, 1 / 6],
    [2, 5 / 6, 1 / 6],
  ],
];
export const bass2: Part = (bar) =>
  BASS2_BARS[bar % BASS2_BARS.length].map(([degree, at, length]) => bass(degree, at, length, 2.5));

// s("cp | [cp cp?*2]").fast(3): each third of the bar, a clap, or a clap and maybe one or two more in its second half.
export const claps1: Part = (_bar, random) =>
  steps(3).flatMap((i) => {
    const at = i / 3;
    if (maybe(random)) return [hit('clap', at)];
    return [hit('clap', at), ...[1 / 6, 1 / 4].filter(() => maybe(random)).map((offset) => hit('clap', at + offset))];
  });

// A random value from 0 to 1 for each whole bar, the same every time (a hash of the bar number).
export function barRandom(bar: number): number {
  const x = Math.sin(bar * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// Smooth random from 0 to 1 (the sketch's perlin): a value at every bar line, eased from one to the next. `bar` may be
// fractional. Like Strudel's perlin, it's the same every time the theme plays.
export function smoothRandom(bar: number): number {
  const whole = Math.floor(bar);
  const t = bar - whole;
  const eased = t * t * (3 - 2 * t);
  return barRandom(whole) + (barRandom(whole + 1) - barRandom(whole)) * eased;
}

// n(perlin.range(0, 6).round().segment(12)).scale(...).sound("gm_lead_6_voice").gain(3).clip(1.7)
//   .sometimesBy(0.3, () => silence), played on a pan flute in place of the voice lead: twelve notes a bar, a degree from 0 to 6 drifting smoothly, a scale a bar in
// turn: E♭5 minor pentatonic, G♭4 pentatonic, D♭5 pentatonic, B♭4 minor pentatonic. Three in ten are left out, and
// each holds 1.7 times its length.
const LEAD1_SCALES = ['eb5:minor:pentatonic', 'gb4:major:pentatonic', 'db5:major:pentatonic', 'bb4:minor:pentatonic'];
export const leadLine1: Part = (bar, random) =>
  steps(12).flatMap((i) => {
    if (random() < 0.3) return [];
    const degree = Math.round(smoothRandom(bar + i / 12) * 6);
    return [note('lead', scaleMidi(LEAD1_SCALES[bar % 4], degree), i / 12, 1.7 / 12, 3)];
  });

// leadLine2: three lines of the supersaw, low-passed at 1 kHz, each six steps a quarter bar (so 24 notes a bar),
// each step one of a few degrees (a list is a chord). The scale changes every 4 bars, over 32: B♭4 Phrygian (8
// bars), A♭4 Dorian (8), G♭4 Ionian (8), E♭4 Aeolian (4), F4 Locrian (4). Gain 5, and 2.5 on the three together.
type Step = readonly (number | readonly number[])[];
const LEAD2_LINES: readonly (readonly Step[])[] = [
  [
    [0, 2, 4],
    [2, 3],
    [4, 6],
    [[1, 2], 2],
    [4, 6],
    [2, [2, 3], 4],
  ],
  [
    [4, 6],
    [4, 5],
    [6, 7],
    [4, 5],
    [5, [5, 6]],
    [4, 5, [4, 6], 7],
  ],
  [[8, 15], [9, 13], [8], [9, 11], [9], [11]],
];
const LEAD2_SCALES = [
  'bb4:phrygian',
  'bb4:phrygian',
  'ab4:dorian',
  'ab4:dorian',
  'gb4:ionian',
  'gb4:ionian',
  'eb4:aeolian',
  'f4:locrian',
];
export const leadLine2: Part = (bar, random) => {
  const scale = LEAD2_SCALES[Math.floor(bar / 4) % LEAD2_SCALES.length];
  return LEAD2_LINES.flatMap((line) =>
    steps(4).flatMap((quarter) =>
      line.flatMap((options, i) => {
        const chosen = pick(random, options);
        return (typeof chosen === 'number' ? [chosen] : chosen).map((degree) =>
          note('saw', scaleMidi(scale, degree), quarter / 4 + i / 24, 1 / 24, 5 * 2.5),
        );
      }),
    ),
  );
};

// s("bd*2").fast(3).gain(4).velocity("0.7 1".fast(8)): six kicks a bar, every third at full velocity, the rest at 0.7.
export const kick3: Part = () => steps(6).map((i) => hit('kick', i / 6, 4 * (i % 3 === 2 ? 1 : 0.7)));
// s("bd").gain(6): one on the bar.
export const kick4: Part = () => [hit('kick', 0, 6)];

export const stack =
  (...parts: Part[]): Part =>
  (bar, random) =>
    parts.flatMap((part) => part(bar, random));

// The interstitial: s("~!3 bd!3"), and n("0 1 2 4 2 1").scale("Gb4:major").sound("gm_bird_tweet:4, gm_sitar"): six
// steps, a kick on each of the last three, and every step a note on both the bird tweet and the sitar. The bird tweet
// and sitar are FluidR3 GM's (Strudel's gm_bird_tweet:4 is another soundfont's).
export const INTERSTITIAL_DEGREES: readonly number[] = [0, 1, 2, 4, 2, 1];
export const interstitial: Part = () => [
  ...[3, 4, 5].map((step) => hit('kick', step / 6)),
  ...INTERSTITIAL_DEGREES.flatMap((degree, step) =>
    (['bird', 'sitar'] as const).map((voice) => note(voice, scaleMidi('gb4:major', degree), step / 6, 1 / 6)),
  ),
];

export const drums1 = stack(noise1(), kick1, hats1, ride1);
export const section1 = stack(drums1, piano1, piano2, bass1, leadLine1);
export const section2 = stack(bass2, noise1(1), kick1, hats1, ride1, piano3, claps1, leadLine2, kick3, kick4);
