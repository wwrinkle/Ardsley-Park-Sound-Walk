// The walk's bundled samples, decoded up front so the first note of each plays. react-native-audio-api decodes a bundled
// asset by its id on a device (Android's fetch can't read one); in a browser a sample is a URL.
import { Note } from '@tonaljs/tonal';
import { getToneSetup } from 'rn-web-audio-compat/tone';
import * as Tone from 'tone';

export type SampleSource = number | string;
// One clip, a list of clips, or clips by name: an instrument's by the note each was recorded at (as3 is A#3), a kit's
// by any other name (kick, snare_2). A kit's clip can't be named like a note.
export type SampleEntry = SampleSource | readonly SampleSource[] | Readonly<Record<string, SampleSource>>;
export type SampleFiles = Readonly<Record<string, SampleEntry>>;

type Bank = {
  clips: Tone.ToneAudioBuffer[];
  named: Map<string, Tone.ToneAudioBuffer>;
  notes: { midi: number; buffer: Tone.ToneAudioBuffer }[];
};

const banks = new Map<string, Bank>();
const loads = new Map<SampleFiles, Promise<void>>();

// A note name as a sample is named (c4, as3, no # since it can't go in a URL path) as MIDI, or null for any other name.
export function sampleNoteMidi(key: string): number | null {
  return /^[a-g]s?-?\d$/.test(key) ? Note.midi(key.replace(/^([a-g])s/, '$1#')) : null;
}

export function sampleKeyToMidi(key: string): number {
  const midi = sampleNoteMidi(key);
  if (midi === null) throw new Error(`Not a note: "${key}"`);
  return midi;
}

// The recording nearest `midi`, from those at `recorded`, and the rate that plays it at that pitch.
export function nearestRecording(recorded: readonly number[], midi: number): { index: number; rate: number } {
  let index = 0;
  recorded.forEach((note, i) => {
    if (Math.abs(note - midi) < Math.abs(recorded[index] - midi)) index = i;
  });
  return { index, rate: 2 ** ((midi - recorded[index]) / 12) };
}

async function decode(source: SampleSource) {
  const { context } = getToneSetup();
  const input = typeof source === 'string' ? await (await fetch(source)).arrayBuffer() : source;
  const decoded = await context.decodeAudioData(input as never);
  if (!decoded) throw new Error(`Could not decode sample ${String(source)}`);
  return new Tone.ToneAudioBuffer(decoded as never);
}

async function loadEntry(name: string, entry: SampleEntry) {
  const bank: Bank = { clips: [], named: new Map(), notes: [] };
  if (typeof entry === 'object' && !Array.isArray(entry)) {
    const pairs = Object.entries(entry as Record<string, SampleSource>);
    const buffers = await Promise.all(pairs.map(([, source]) => decode(source)));
    if (pairs.every(([key]) => sampleNoteMidi(key) !== null)) {
      bank.notes = pairs.map(([key], i) => ({ midi: sampleKeyToMidi(key), buffer: buffers[i] }));
    } else {
      pairs.forEach(([key], i) => bank.named.set(key, buffers[i]));
    }
  } else {
    bank.clips = await Promise.all((Array.isArray(entry) ? entry : [entry as SampleSource]).map(decode));
  }
  banks.set(name, bank);
}

// Each set loads once, by identity. A failed load is tried again on the next call.
export function loadSamples(files: SampleFiles): Promise<void> {
  let loading = loads.get(files);
  if (!loading) {
    loading = Promise.all(Object.entries(files).map(([name, entry]) => loadEntry(name, entry))).then(() => {});
    loading.catch(() => loads.delete(files));
    loads.set(files, loading);
  }
  return loading;
}

// The recording to play for a note, and at what rate; null until its samples load.
export function pitchedSample(name: string, midi: number): { buffer: Tone.ToneAudioBuffer; rate: number } | null {
  const notes = banks.get(name)?.notes;
  if (!notes?.length) return null;
  const { index, rate } = nearestRecording(
    notes.map((n) => n.midi),
    midi,
  );
  return { buffer: notes[index].buffer, rate };
}

// A kit's clip by its name, or a voice clip by its place in the list; null until its samples load.
export function sampleClip(name: string, clip: number | string = 0): Tone.ToneAudioBuffer | null {
  const bank = banks.get(name);
  if (typeof clip === 'string') return bank?.named.get(clip) ?? null;
  const clips = bank?.clips;
  return clips?.length ? clips[Math.min(clip, clips.length - 1)] : null;
}
