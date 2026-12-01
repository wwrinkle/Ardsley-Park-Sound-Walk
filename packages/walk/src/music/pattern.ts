import { noteMidi, scaleMidi } from './scale';

// One note of a pattern: [pitch, start, length], the start and length in bars. The pitch is a degree of the pattern's
// scale, or a note name with its octave ('Bb4').
export type PatternNote = readonly [pitch: number | string, start: number, length: number];

export interface PatternOptions {
  // The notes of each bar, repeating: bar n plays pattern[n % pattern.length].
  pattern: readonly (readonly PatternNote[])[];
  // The bar numbers it plays over (barNumbers).
  bars: readonly number[];
  barS: number;
  // A scale name for scaleMidi, such as 'g1:major'. Only a pattern of degrees needs one.
  scale?: string;
  // The fraction of each note's length it holds for, leaving a gap before the next. 1 holds it the whole length.
  clip?: number;
}

function pitchMidi(pitch: number | string, scale: string | undefined): number {
  if (typeof pitch === 'string') return noteMidi(pitch);
  if (scale === undefined) throw new Error(`A degree (${pitch}) in a pattern with no scale`);
  return scaleMidi(scale, pitch);
}

// A pattern's Tone.Part events over the given bars: when each note starts, its MIDI note and how long it holds.
export const patternEvents = ({ pattern, bars, barS, scale, clip = 1 }: PatternOptions) =>
  bars.flatMap((bar) =>
    pattern[bar % pattern.length].map(([pitch, start, length]) => ({
      time: (bar + start) * barS,
      midi: pitchMidi(pitch, scale),
      holdS: length * barS * clip,
    })),
  );
