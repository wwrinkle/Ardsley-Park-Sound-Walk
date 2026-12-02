// The Darkest Point theme, from a Strudel sketch (described here, built from scratch in Tone.js). In 3/4 at 100 BPM
// (setcpm(100 / 3)): a Strudel cycle is one of its bars, 1.8 s, laid out from 0 on the transport.
//
//   $: n("<0 1> [[4 | [4, 5]] | 5] <7 [8 | [7, 8]]>").scale("d3:major").sound("gm_dulcimer")
//        .lpf(sine.seg(8).range(1000, 2000).slow(3))
//   $: n(perlin.range(-3, 5).mul(saw.slow(8)).add("0 | 2 | 4").segment(2).round().fast(4))
//        .scale("<d3:major d4:major>/8").s("gm_recorder")
//        .sometimesBy(sine.seg(16).range(.2, .7).slow(4), () => silence)
//        .crush(sine.seg(16).range(5, 7).slow(2)).room(.4).roomfade(1.4)
//
// Strudel reads a sine (and perlin) at the start of the event, or of the segment it's cut into: the values here are
// read the same way. The dulcimer and recorder are FluidR3 GM's.
import { scaleMidi } from '../../music/scale';
import { smoothRandom } from '../../music/smoothRandom';
import { wave } from '../../music/wave';

export const BAR_S = (60 / 100) * 3;

// A note: when it starts and how long it lasts, in bars.
export type DulcimerNote = { at: number; length: number; midi: number; cutoffHz: number };
export type RecorderNote = { at: number; length: number; midi: number; bits: number };

const d3 = (degree: number) => scaleMidi('d3:major', degree);

// The dulcimer's low-pass: a sine from 1 to 2 kHz over three bars, in eight steps (each 3/8 of a bar long), read at
// the start of the step the note starts in.
export function dulcimerCutoffHz(t: number): number {
  const step = 3 / 8;
  return 1000 + 1000 * wave(Math.floor(t / step) * step, 3);
}

// Three notes a bar, a third of a bar each: 0 or 1 (bar by bar); then 5 half the time, else 4 or the chord 4 and 5;
// then 7 on even bars, and on odd bars 8 or the chord 7 and 8.
export function dulcimerBar(bar: number, random: () => number = Math.random): DulcimerNote[] {
  const odd = bar % 2 === 1;
  const steps: number[][] = [
    [odd ? 1 : 0],
    random() < 0.5 ? [5] : random() < 0.5 ? [4] : [4, 5],
    !odd ? [7] : random() < 0.5 ? [8] : [7, 8],
  ];
  return steps.flatMap((degrees, i) =>
    degrees.map((degree) => ({
      at: i / 3,
      length: 1 / 3,
      midi: d3(degree),
      cutoffHz: dulcimerCutoffHz(bar + i / 3),
    })),
  );
}

// The recorder line runs four times as fast as the sketch writes it (.fast(4)), so its own cycles ("inner" ones) are
// a quarter bar each. In them: a smooth random degree from -3 to 5, scaled by a ramp from 0 to 1 over eight inner
// cycles (two bars, so every two bars it starts on its added note), plus 0, 2 or 4 (chosen each inner cycle), read
// twice an inner cycle: eight notes a bar.
export const RECORDER_NOTES_PER_BAR = 8;

export function recorderDegree(u: number, added: number): number {
  const wander = -3 + 8 * smoothRandom(u);
  const ramp = u / 8 - Math.floor(u / 8);
  return Math.round(wander * ramp + added);
}

// The scale: D3 major for eight bars, then D4 major for eight.
export const recorderScale = (bar: number) => (Math.floor(bar / 8) % 2 === 0 ? 'd3:major' : 'd4:major');

// How likely a note is to be left out: a sine from 0.2 to 0.7 over four bars, in sixteen steps (a quarter bar each).
export function recorderRestChance(t: number): number {
  return 0.2 + 0.5 * wave(Math.floor(t * 4) / 4, 4);
}

// The crush, in bits: a sine from 5 to 7 over two bars, in sixteen steps (an eighth of a bar, one a note).
export function recorderBits(t: number): number {
  return 5 + 2 * wave(Math.floor(t * 8) / 8, 2);
}

export function recorderBar(bar: number, random: () => number = Math.random): RecorderNote[] {
  const notes: RecorderNote[] = [];
  let added = 0;
  for (let i = 0; i < RECORDER_NOTES_PER_BAR; i++) {
    const at = i / RECORDER_NOTES_PER_BAR;
    const u = 4 * (bar + at);
    if (i % 2 === 0) added = [0, 2, 4][Math.floor(random() * 3)];
    if (random() < recorderRestChance(bar + at)) continue;
    notes.push({
      at,
      length: 1 / RECORDER_NOTES_PER_BAR,
      midi: scaleMidi(recorderScale(bar), recorderDegree(u, added)),
      bits: recorderBits(bar + at),
    });
  }
  return notes;
}

// Every note the theme can play, for the zone's `samples`.
export function dulcimerNotes(): number[] {
  return [...new Set([0, 1, 4, 5, 7, 8].map(d3))].sort((a, b) => a - b);
}
export function recorderNotes(): number[] {
  // Wander × ramp is from -3 to 5, plus 0 to 4: degrees -3 to 9, in either octave's scale.
  const degrees = Array.from({ length: 13 }, (_, i) => i - 3);
  const midis = ['d3:major', 'd4:major'].flatMap((scale) => degrees.map((d) => scaleMidi(scale, d)));
  return [...new Set(midis)].sort((a, b) => a - b);
}
