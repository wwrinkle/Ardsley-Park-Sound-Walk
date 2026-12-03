// The softball field's music, from a Strudel sketch (described here, built from scratch in Tone.js), at the baseball
// field's tempo and in its arrangement. The baseball field starts together and comes apart walking out from home
// plate; this one starts apart and comes together. At home plate the lines play in the sketch's first keys, and
// walking out they move a semitone at a time into its second, all A♭ major (the sketch alternates the two every 8
// bars, only to hear both).
//
//   const lines = [
//     n("<1*2 [2 [0 1]]>").scale("Ab:major").sound("gm_rock_organ:4").fast(4).clip(.96),
//     n("<~ [4 5]!3>").scale("C:major Ab:Major".slow(16)).sound("gm_rock_organ:4").fast(4).clip(.96),
//     n("<0?0.25*[2 | 3]>").scale("Ab4:major Ab:major".slow(16)).sound("gm_rock_organ:4").fast(4).clip(.7),
//     n("<0 2 [1 2] 2>").scale("Bb4:major Ab:major".slow(16)).sound("gm_rock_organ:4").fast(4).clip(.96)
//   ]
//   $: arrange([2, silence], [4, stack(...lines.slice(0, 1))], [4, stack(...lines.slice(0, 2))],
//              [4, stack(...lines.slice(0, 3))], [8, stack(...lines.slice(0, 4))]).postgain(.8)
//   $: s("bd*4").lpf(700).postgain(.7)
//   $: s("[hh [hh | hh*2]]*4").lpf(sine.seg(16).range(1000, 15000).slow(2.5)).room(.6).pan(0)
//   $: s("[~ [~ | hh | hh*2 | hh*3 | hh*4]]*4").lpf(sine.seg(16).range(1000, 15000).slow(3.5)).room(.6).pan(1)
//
// Four rock organ lines, each a figure of one, two or four beats repeated, each note held a share of its own length
// (the clip): 0.96, the third 0.7. The first, in A♭ major from A♭3, alternates two eighths of B♭ with an eighth of C
// and two sixteenths. The second rests a beat, then plays two eighths a beat for three. The third plays its tonic two
// or three times a beat, each note left out a quarter of the time. The fourth plays a quarter, a quarter, two eighths,
// a quarter. They come in one at a time like the baseball field's (sectionAt), and play on the beat: the sketch
// defines the drift but doesn't use it. Under them throughout, a kick on every beat and two closed hats: on the left
// the baseball field's (an eighth, then an eighth or two sixteenths), its low-pass sweeping from 1 to 15 kHz and back
// every 2.5 bars; on the right one on the off-beat eighths only, a rest, one, or the eighth split into two, three or
// four, its low-pass sweeping every 3.5 bars.
//
// The keys follow the walker's distance from home plate, like the baseball field's (keyShift): within NEAR_M the
// sketch's first keys, the first line in A♭ major from A♭3, the second in C major from C3, the third in A♭ major
// from A♭4 and the fourth in B♭ major from B♭4. Walking out, each line moves a semitone at a time toward A♭ major
// from A♭3, getting there at FAR_M: the second up 8 semitones, the third down an octave, the fourth down 14.
import { noteMidi, scaleMidi } from '../../music/scale';
import { hatBeat, type KeyWalk, keyShift as walkKey, sectionAt } from '../baseball-field/pattern';

export { ARRANGEMENT_BARS, hatCutoffHz, sectionAt, TEMPO } from '../baseball-field/pattern';

// Every key is A♭ major moved by some semitones.
export const SCALE = 'Ab3:major';
const AB = noteMidi('Ab3');
const fromAb = (note: string) => noteMidi(note) - AB;

const mod = (n: number, m: number) => ((n % m) + m) % m;

// A note of a beat: a scale degree, where it starts in the beat and how long it lasts, in beats.
export type Hit = { degree: number; at: number; length: number };

// `degrees` (null for a rest) evenly over `length` beats from `at`.
const even = (degrees: readonly (number | null)[], at = 0, length = 1): Hit[] =>
  degrees.flatMap((degree, i) =>
    degree === null ? [] : [{ degree, at: at + (i * length) / degrees.length, length: length / degrees.length }],
  );

export type Line = {
  // The notes of its `beat`-th beat (counting from 0), its chances rolled with `random`.
  beat: (beat: number, random: () => number) => Hit[];
  // How much of its length each note holds.
  clip: number;
  // Its key at home plate, in semitones from A♭3: it moves to 0 walking out.
  homeKey: number;
};

export const LINES: readonly Line[] = [
  // <1*2 [2 [0 1]]>
  {
    beat: (b) => (mod(b, 2) === 0 ? even([1, 1]) : [...even([2], 0, 0.5), ...even([0, 1], 0.5, 0.5)]),
    clip: 0.96,
    homeKey: 0,
  },
  // <~ [4 5]!3>
  { beat: (b) => (mod(b, 4) === 0 ? [] : even([4, 5])), clip: 0.96, homeKey: fromAb('C3') },
  // <0?0.25*[2 | 3]>
  {
    beat: (_b, random) => {
      const count = random() < 0.5 ? 2 : 3;
      return even(Array.from({ length: count }, () => (random() < 0.25 ? null : 0)));
    },
    clip: 0.7,
    homeKey: fromAb('Ab4'),
  },
  // <0 2 [1 2] 2>
  { beat: (b) => even([[0], [2], [1, 2], [2]][mod(b, 4)]), clip: 0.96, homeKey: fromAb('Bb4') },
];

// Where each line's key is between home plate and A♭ major: its home key within NEAR_M (15 ft, like the baseball
// field's), A♭ from FAR_M, about 4 m short of the outfield's back edge (73 m from home plate).
export const NEAR_M = 4.572;
export const FAR_M = 69;
export const HYSTERESIS_M = 3;
const KEY_WALK: KeyWalk = { nearM: NEAR_M, farM: FAR_M, hysteresisM: HYSTERESIS_M };

// How many semitones a line has moved from its home key toward A♭, at `distanceM` from home plate, given where it is
// now (`current`, or null to start). An unplaced home plate keeps it in its home key.
export const keyShift = (line: Line, distanceM: number | null | undefined, current: number | null = null) =>
  walkKey(-line.homeKey, distanceM, current, KEY_WALK);

export type OrganNote = { midi: number; at: number; length: number; clip: number };

// The organ notes of the transport's beat `step` (of this tempo, counting from 0): each playing line's notes, where
// they start in the beat and how long they last, in beats. `moved`: how far each line has moved from its home key
// (keyShift).
export function organStep(
  step: number,
  moved: readonly number[] = LINES.map(() => 0),
  random: () => number = Math.random,
): OrganNote[] {
  const section = sectionAt(Math.floor(step / 4));
  return LINES.slice(0, section.lines).flatMap((line, i) =>
    line.beat(step, random).map((hit) => ({
      midi: scaleMidi(SCALE, hit.degree) + line.homeKey + moved[i],
      at: hit.at,
      length: hit.length,
      clip: line.clip,
    })),
  );
}

// Every degree a line can play: its beats over its longest figure, every note played (a high roll keeps the third
// line's notes).
const degreesOf = (line: Line): number[] =>
  [0, 1, 2, 3].flatMap((b) => line.beat(b, () => 0.99).map((hit) => hit.degree));

export const organNotes = () =>
  [
    ...new Set(
      LINES.flatMap((line) => {
        const keys = Array.from(
          { length: Math.abs(line.homeKey) + 1 },
          (_, i) => line.homeKey - i * Math.sign(line.homeKey),
        );
        return degreesOf(line).flatMap((d) => keys.map((key) => scaleMidi(SCALE, d) + key));
      }),
    ),
  ].sort((a, b) => a - b);

// The left hats of one beat (the baseball field's): offsets from the beat, in beats.
export const hatBeatLeft = hatBeat;

// The right hats of one beat: offsets from the beat, in beats. The off-beat eighth only: a rest, or one, two, three or
// four hats across it, each a fifth of the time.
export const hatBeatRight = (random: () => number = Math.random): number[] => {
  const count = Math.min(Math.floor(random() * 5), 4);
  return Array.from({ length: count }, (_, i) => 1 / 2 + i / (2 * count));
};
export const LEFT_SWEEP_BARS = 2.5;
export const RIGHT_SWEEP_BARS = 3.5;
