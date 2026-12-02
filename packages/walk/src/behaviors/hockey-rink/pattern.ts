// The hockey rink's music, from a Strudel sketch (described here, built from scratch in Tone.js). Six rock organ
// themes in A minor, one for each of the rink's points, each a one-bar figure whose tempo swells over sixteen bars
// (swellClock.ts): faster, then slower, so the themes drift against each other and back. Three swell together, and
// three each a quarter of the swell later. Under them, for the whole rink, a kick on every beat that ducks the organs,
// and a burst of driven white noise on every off-beat eighth.
//
//   $: swell([0.7, 16])(n("<4>*4").scale("A2:minor").sound("gm_rock_organ").room(.5)).orbit(2).gain(2)
//   $: swell([0.7, 16])(n("<2 [1 2]>*4").scale("A3:minor").sound("gm_rock_organ").room(.5)).orbit(2)
//   $: swell([0.7, 16, .25])(n("<1 0?>*4").scale("A3:minor").sound("gm_rock_organ").room(.5)).orbit(2)
//   $: swell([0.7, 16, .5])(n("<4 [5 4]>*4").scale("A3:minor").sound("gm_rock_organ").room(.5)).orbit(2)
//   $: swell([0.7, 16, .75])(note("<G4 G#4>*4").sound("gm_rock_organ").room(.5)).orbit(2)
//   $: swell([0.7, 16])(n("<2>*4").scale("A4:minor").sound("gm_rock_organ").room(.5)).orbit(2).clip(0.5).struct("x*6")
//   $: s("bd*4").duck(2).datt(0.05).duckons(0.2).duckdepth(0.7).lpf(200).room(.6).roomsize(9)
//   $: s("[~ white]*4").gain(sine.seg(16).range(.3, .5).slow(4)).dist(1.5).postgain(.3).lpf(1700)
//
// A Strudel cycle is a bar (2 s on the transport). A theme's notes are laid out in steps of its own bar, 24 to a bar.
import { noteMidi, scaleMidi } from '../../music/scale';
import type { Swell } from '../../music/swellClock';
import { barSeconds, TRANSPORT_BPM } from '../../music/tempo';
import { wave } from '../../music/wave';

export const BAR_S = barSeconds(TRANSPORT_BPM);
export const STEPS_PER_BAR = 24;
const QUARTER = STEPS_PER_BAR / 4;
const EIGHTH = STEPS_PER_BAR / 8;

// A note of a theme: its start and length in steps, and how likely it is to play (1 unless it's said).
export type ThemeNote = { step: number; length: number; midi: number; chance?: number };

export type Theme = {
  // The point it belongs to (its id), and the point's name.
  id: string;
  name: string;
  // One bar, repeated.
  notes: readonly ThemeNote[];
  swell: Swell;
  // Its level, against the others' 1.
  level: number;
  // How much of its length each note holds.
  clip: number;
};

const SWELL_DEPTH = 0.7;
const SWELL_BARS = 16;
const swell = (phase: number): Swell => ({ depth: SWELL_DEPTH, periodBars: SWELL_BARS, phase });

// Quarter notes, alternating between two figures: `a` on beats 1 and 3, `b` on 2 and 4. A figure is one note, or two
// eighths.
type Figure = number | readonly [number, number];
function alternating(a: Figure, b: Figure, chanceOfB = 1): ThemeNote[] {
  const notes: ThemeNote[] = [];
  for (let beat = 0; beat < 4; beat++) {
    const figure = beat % 2 === 0 ? a : b;
    const chance = beat % 2 === 0 ? undefined : chanceOfB < 1 ? chanceOfB : undefined;
    const step = beat * QUARTER;
    if (typeof figure === 'number') notes.push({ step, length: QUARTER, midi: figure, ...(chance && { chance }) });
    else figure.forEach((midi, i) => notes.push({ step: step + i * EIGHTH, length: EIGHTH, midi }));
  }
  return notes;
}

const a2 = (degree: number) => scaleMidi('a2:minor', degree);
const a3 = (degree: number) => scaleMidi('a3:minor', degree);
const a4 = (degree: number) => scaleMidi('a4:minor', degree);

// From one end of the rink to the other (the points' order in zone-data.json): the low E and the B-A at the
// south-west end, the C-B and E-F in the middle, the G-G♯ and the high C at the north-east end.
export const THEMES: readonly Theme[] = [
  {
    id: 'rink-low-e',
    name: 'Low E',
    notes: alternating(a2(4), a2(4)),
    swell: swell(0),
    level: 2,
    clip: 1,
  },
  {
    id: 'rink-b-a',
    name: 'B and A',
    // The A is there half the time.
    notes: alternating(a3(1), a3(0), 0.5),
    swell: swell(0.25),
    level: 1,
    clip: 1,
  },
  {
    id: 'rink-c-b',
    name: 'C and B',
    notes: alternating(a3(2), [a3(1), a3(2)]),
    swell: swell(0),
    level: 1,
    clip: 1,
  },
  {
    id: 'rink-e-f',
    name: 'E and F',
    notes: alternating(a3(4), [a3(5), a3(4)]),
    swell: swell(0.5),
    level: 1,
    clip: 1,
  },
  {
    id: 'rink-g-g-sharp',
    name: 'G and G sharp',
    notes: alternating(noteMidi('G4'), noteMidi('G#4')),
    swell: swell(0.75),
    level: 1,
    clip: 1,
  },
  {
    id: 'rink-high-c',
    name: 'High C',
    // Six to the bar, each held half its length.
    notes: Array.from({ length: 6 }, (_, i) => ({ step: i * 4, length: 4, midi: a4(2) })),
    swell: swell(0),
    level: 1,
    clip: 0.5,
  },
];

// The notes of a theme that start on `step` (counting from its bar 0), with their chances rolled.
export function themeNotesAt(theme: Theme, step: number, random: () => number = Math.random): ThemeNote[] {
  const inBar = ((step % STEPS_PER_BAR) + STEPS_PER_BAR) % STEPS_PER_BAR;
  return theme.notes.filter((n) => n.step === inBar && (n.chance === undefined || random() < n.chance));
}

export const organNotes = () => [...new Set(THEMES.flatMap((t) => t.notes.map((n) => n.midi)))].sort((a, b) => a - b);

// Where each theme comes in, in meters from its point: full within FULL_M, falling by FADE_DB to SILENT_M, silent
// beyond. The rink is about 24 by 40 m with the points 12 m apart across it and 13.4 m along it, so from most of the
// rink three or more themes are heard, and from the middle (14.6 m from the corner points) all six. On a point, its
// neighbors 12 and 13.4 m away come through about 10 dB down, the diagonal ones (about 18 m) about 16 dB.
export const FULL_M = 3;
export const SILENT_M = 20;
export const FADE_DB = -18;

// The kick: on every beat. Each one ducks the organs to DUCK.level over DUCK.downS, and lets them back up over
// DUCK.upS.
export const KICKS = [0, 1 / 4, 1 / 2, 3 / 4];
export const DUCK = { level: 0.3, downS: 0.2, upS: 0.05 };

// The noise: an eighth on the off-beat of every beat. Its gain sways from 0.3 to 0.5 and back over four bars, held for
// a beat at a time.
export const NOISE_HITS = [1 / 8, 3 / 8, 5 / 8, 7 / 8];
export const NOISE_LENGTH = 1 / 8;
export const noiseGain = (bars: number) => 0.3 + 0.2 * wave(Math.floor(bars * 4) / 4, 4);
