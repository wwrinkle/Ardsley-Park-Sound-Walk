// The basketball court's music, ported from a Strudel sketch: a rock organ line in B dorian, a synth bass ducked by a
// four-on-the-floor kick, hi-hats and claps. A Strudel cycle is the transport's bar (2 s). What plays in each bar is
// worked out here, as offsets into the bar; index.ts schedules it and voices.ts plays it.
//
//   $: n("<0 [[[1 2] | [2 3]] 2] [2 [2 | 4]] [2 [[4 5] | [5 6]]]>*4").scale("b4:dorian").sound("gm_rock_organ")
//        .clip(.8).room(.5).penv(0.25).panchor(1).patt(.05)
//   $: n("<0 0 2 3 0 0 3 [4 -3]>").scale("b1:dorian").sound("gm_synth_bass_1:1").orbit(2)
//        .struct("<x!3*8 x*[8 | 6]>").penv(sine.seg(16).range(0.5, 3).slow(2)).patt(.1)
//   $: s("[hh | oh] [hh | oh | ~]").fast(8).room(.5).vel(sine.segment(8).range(0.4, 1).slow(2))
//   $: s("<bd!3*4 bd*[4 | 6]>").duckorbit(2).duckattack(0.2).duckdepth(0.8)
//   $: s("<[~ cp]!3 [~ cp*2]>").fast(4).postgain(.3).clip(.25).room(.6).roomsize(7)
//
// The sketch's last line, s("brown"), is left out: the zone keeps the fields' noise bed.
import type { HatKind } from '../../noise/hats';
import { scaleMidi } from '../../music/scale';
import { barSeconds, TRANSPORT_BPM } from '../../music/tempo';
import { wave } from '../../music/wave';

export const BAR_S = barSeconds(TRANSPORT_BPM);

const mod = (n: number, m: number) => ((n % m) + m) % m;
const either = <T>(a: T, b: T, random: () => number) => (random() < 0.5 ? a : b);

// A note: its start and length in bars, and its MIDI note.
export type Note = { at: number; length: number; midi: number };

// The organ: a bar of four beats, the last three each choosing between two figures.
export const ORGAN_SCALE = 'b4:dorian';
// Each note holds for this much of its length.
export const ORGAN_CLIP = 0.8;
// It slides up a quarter semitone into each note, over 50 ms.
export const ORGAN_SCOOP = { semitones: 0.25, attackS: 0.05 };

export function organBar(random: () => number = Math.random): Note[] {
  const [a, b] = either([1, 2], [2, 3], random);
  const c = either(2, 4, random);
  const [d, e] = either([4, 5], [5, 6], random);
  const notes: [number, number, number][] = [
    [0, 1 / 4, 0],
    [1 / 4, 1 / 16, a],
    [5 / 16, 1 / 16, b],
    [3 / 8, 1 / 8, 2],
    [1 / 2, 1 / 8, 2],
    [5 / 8, 1 / 8, c],
    [3 / 4, 1 / 8, 2],
    [7 / 8, 1 / 16, d],
    [15 / 16, 1 / 16, e],
  ];
  return notes.map(([at, length, degree]) => ({ at, length, midi: scaleMidi(ORGAN_SCALE, degree) }));
}

// Every note the organ can play.
export const organNotes = () => [0, 1, 2, 3, 4, 5, 6].map((degree) => scaleMidi(ORGAN_SCALE, degree));

// The bass: a degree a bar over eight bars (the last splitting in two), in eighths, but every fourth bar in eighths or
// sixths.
export const BASS_SCALE = 'b1:dorian';
const BASS_DEGREES: readonly (number | readonly [number, number])[] = [0, 0, 2, 3, 0, 0, 3, [4, -3]];
// Its scoop runs from half a semitone to three and back over two bars, held for an eighth at a time; the slide takes
// 100 ms.
export const BASS_SCOOP_S = 0.1;
export const bassScoop = (bars: number) => 0.5 + 2.5 * wave(Math.floor(bars * 8) / 8, 2);

export function bassBar(bar: number, random: () => number = Math.random): (Note & { scoop: number })[] {
  const count = mod(bar, 4) === 3 ? either(8, 6, random) : 8;
  const degrees = BASS_DEGREES[mod(bar, BASS_DEGREES.length)];
  return Array.from({ length: count }, (_, i) => {
    const at = i / count;
    const degree = typeof degrees === 'number' ? degrees : degrees[at < 1 / 2 ? 0 : 1];
    return { at, length: 1 / count, midi: scaleMidi(BASS_SCALE, degree), scoop: bassScoop(bar + at) };
  });
}

export const bassNotes = () =>
  [...new Set(BASS_DEGREES.flat())].sort((a, b) => a - b).map((degree) => scaleMidi(BASS_SCALE, degree));

// The hats: sixteenths in pairs, the first closed or open, the second closed, open or a rest. Their velocity sways from
// 0.4 to 1 and back over two bars, held for a quarter bar at a time.
export const hatVelocity = (bars: number) => 0.4 + 0.6 * wave(Math.floor(bars * 4) / 4, 2);
const SECOND_HATS: readonly (HatKind | null)[] = ['closed', 'open', null];

export function hatBar(
  bar: number,
  random: () => number = Math.random,
): { at: number; kind: HatKind; velocity: number }[] {
  const hits: { at: number; kind: HatKind; velocity: number }[] = [];
  for (let pair = 0; pair < 8; pair++) {
    const first: HatKind = either('closed', 'open', random);
    const second = SECOND_HATS[Math.min(2, Math.floor(random() * 3))];
    hits.push({ at: pair / 8, kind: first, velocity: hatVelocity(bar + pair / 8) });
    if (second) hits.push({ at: pair / 8 + 1 / 16, kind: second, velocity: hatVelocity(bar + pair / 8 + 1 / 16) });
  }
  return hits;
}

// The kick: four on the floor, but every fourth bar four or six. Offsets into the bar, in bars.
export function kickBar(bar: number, random: () => number = Math.random): number[] {
  const count = mod(bar, 4) === 3 ? either(4, 6, random) : 4;
  return Array.from({ length: count }, (_, i) => i / count);
}
// Each kick ducks the bass to a fifth, letting it back up over 200 ms.
export const DUCK = { depth: 0.8, attackS: 0.2 };

// The claps: on the off-beat eighth of each beat, and twice (sixteenths) on the last. Each holds for a quarter of its
// length. [offset into the bar, length], in bars.
export const CLAP_CLIP = 0.25;
export const CLAPS: readonly (readonly [number, number])[] = [
  [1 / 8, 1 / 8],
  [3 / 8, 1 / 8],
  [5 / 8, 1 / 8],
  [7 / 8, 1 / 16],
  [15 / 16, 1 / 16],
];
