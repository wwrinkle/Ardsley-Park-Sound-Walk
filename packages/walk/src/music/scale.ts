import { Note, Scale } from '@tonaljs/tonal';

const scales = new Map<string, number[]>();

// One octave of the scale, as MIDI notes from its tonic.
function scaleNotes(name: string): number[] {
  let notes = scales.get(name);
  if (!notes) {
    const scale = Scale.get(name.replaceAll(':', ' '));
    notes = scale.notes.map((note) => Note.midi(note)).filter((midi): midi is number => midi !== null);
    if (scale.empty || notes.length === 0) throw new Error(`Unknown scale, or one with no octave: "${name}"`);
    scales.set(name, notes);
  }
  return notes;
}

// The MIDI note `step` degrees up the scale ('e1:major:pentatonic'), from 0 at the tonic. Past either end of the scale
// it carries on in the next octave.
export function scaleMidi(name: string, step: number): number {
  const notes = scaleNotes(name);
  const octaves = Math.floor(step / notes.length);
  return notes[step - octaves * notes.length] + 12 * octaves;
}

// The MIDI note of a note name with its octave ('Bb4').
export function noteMidi(name: string): number {
  const midi = Note.midi(name);
  if (midi === null) throw new Error(`Not a note name with an octave: "${name}"`);
  return midi;
}

export const midiToHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
