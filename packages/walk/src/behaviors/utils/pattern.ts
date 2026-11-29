import { scaleMidi } from './scale';

// One note of a pattern: [degree of the scale, start, length], the start and length in bars.
export type PatternNote = readonly [degree: number, start: number, length: number];

export interface PatternOptions {
  // The notes of each bar, repeating: bar n plays pattern[n % pattern.length].
  pattern: readonly (readonly PatternNote[])[];
  // The bar numbers it plays over (barNumbers).
  bars: readonly number[];
  barS: number;
  // A scale name for scaleMidi, such as 'g1:major'.
  scale: string;
  // The fraction of each note's length it holds for, leaving a gap before the next. 1 holds it the whole length.
  clip?: number;
}

// A pattern's Tone.Part events over the given bars: when each note starts, its MIDI note and how long it holds.
export const patternEvents = ({ pattern, bars, barS, scale, clip = 1 }: PatternOptions) =>
  bars.flatMap((bar) =>
    pattern[bar % pattern.length].map(([degree, start, length]) => ({
      time: (bar + start) * barS,
      midi: scaleMidi(scale, degree),
      holdS: length * barS * clip,
    })),
  );
