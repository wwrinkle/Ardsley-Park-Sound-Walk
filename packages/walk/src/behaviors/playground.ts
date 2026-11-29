import { FdnReverb } from 'rn-web-audio-compat/tone';
import * as Tone from 'tone';
import { pitchedSample } from '../samples';
import { hatBuffer } from './noise/hats';
import { createPlaygroundNoise } from './noise/playground';
import type { Behavior, ZoneOutput } from './types';
import { barNumbers } from './utils/bars';
import { type PatternNote, patternEvents } from './utils/pattern';
import { scaleMidi } from './utils/scale';
import { createVoices, playSample } from './utils/voices';

// The arrangement runs a little faster than the walk's bars.
const SPEED = 1.2;
const BAR_S = 2 / SPEED;

// The arrangement: marimba and bass alone, then hi-hats, then the melody, then open hats, and out again the same way.
export const PERIOD_S = 32 * BAR_S;

// [degree of G major, start, length], in bars, repeating every four.
const BASS: readonly (readonly PatternNote[])[] = [
  [
    [0, 0, 0.5],
    [1, 0.5, 0.25],
    [3, 0.75, 0.25],
  ],
  [
    [2, 0, 0.25],
    [2, 0.25, 0.5],
    [4, 0.75, 0.25],
  ],
  [[3, 0, 1]],
  [[4, 0.75, 0.25]],
];
// [start in bars, how often it plays].
const HAT_HITS = [
  [0, 0.75],
  [0.75, 1],
  [0.875, 1],
] as const;
const MELODY_SLOTS = 8;
// How often each of a pair of melody slots plays.
const MELODY_KEEP = [0.45, 0.9] as const;

// Each part's Tone.Part events, over the bars of the arrangement it plays in. `bar` is where a note falls in the
// arrangement, for the slow waves.
export const bassEvents = () =>
  patternEvents({ pattern: BASS, bars: barNumbers(0, 28), barS: BAR_S, scale: 'g1:major', clip: 0.9 });

export const hatEvents = () =>
  barNumbers(4, 32).flatMap((bar) => HAT_HITS.map(([at, keep]) => ({ time: (bar + at) * BAR_S, bar: bar + at, keep })));

export const openHatEvents = () => barNumbers(12, 20).flatMap((bar) => [0.25, 0.75].map((at) => (bar + at) * BAR_S));

export const melodyEvents = () =>
  barNumbers(8, 24).flatMap((bar) =>
    Array.from({ length: MELODY_SLOTS }, (_, slot) => ({
      time: (bar + slot / MELODY_SLOTS) * BAR_S,
      bar: bar + slot / MELODY_SLOTS,
      keep: MELODY_KEEP[slot % 2],
    })),
  );

const wave = (bars: number, period: number) => 0.5 + 0.5 * Math.sin((2 * Math.PI * bars) / period);

// The melody wanders around G pentatonic, its range opening and closing with two slow waves.
const melodyRange = (bar: number) => ({ low: -3 - 7 * wave(bar, 16), high: 3 + 7 * wave(bar, 4) });
const MELODY_SCALE = 'g4:pentatonic';

export function melodyDegree(bar: number, random: number): number {
  const { low, high } = melodyRange(bar);
  return Math.ceil(low + random * (high - low));
}

// Every note the melody can play (random is in [0, 1), so a degree runs from ceil(low) to at most ceil(high)).
export function melodyNotes(): number[] {
  const notes = new Set<number>();
  for (const { bar } of melodyEvents()) {
    const { low, high } = melodyRange(bar);
    for (let degree = Math.ceil(low); degree <= Math.ceil(high); degree++) notes.add(scaleMidi(MELODY_SCALE, degree));
  }
  return [...notes];
}

const hatCutoff = (bar: number) => 1500 + 2500 * wave(bar, 4);

export function createPlaygroundVoices(output: ZoneOutput) {
  const voices = createVoices();
  const room = new FdnReverb({ decay: 2, lowpass: 15000, damping: 1000, wet: 1 });
  room.connect(output);
  const send = (amount: number) => new Tone.Gain(amount).connect(room);

  const bassFilter = new Tone.Filter({ type: 'lowpass', frequency: 350, Q: 1, rolloff: -12 });
  const bassPost = new Tone.Gain(0.4);
  const bassSend = send(0.3);
  bassFilter.connect(bassPost);
  bassPost.connect(output);
  bassPost.connect(bassSend);
  const marimbaLevel = new Tone.Gain(0.8).connect(bassFilter);
  const bassLevel = new Tone.Gain(0.8).connect(bassFilter);

  const melodyPost = new Tone.Gain(0.5);
  const melodySend = send(0.4);
  melodyPost.connect(output);
  melodyPost.connect(melodySend);
  const celestaLevel = new Tone.Gain(0.1).connect(melodyPost);
  // 0.8, less 3.7 dB: this organ recording is that much louder than the one the melody was balanced with.
  const organLevel = new Tone.Gain(0.52).connect(melodyPost);

  const hatFilter = new Tone.Filter({ type: 'lowpass', frequency: 2750, Q: 1, rolloff: -12 });
  const hatLevel = new Tone.Gain(0.8).connect(hatFilter);
  const hatSend = send(0.2);
  hatFilter.connect(output);
  hatFilter.connect(hatSend);
  const openFilter = new Tone.Filter({ type: 'lowpass', frequency: 900, Q: 1, rolloff: -12 });
  const openLevel = new Tone.Gain(0.4).connect(openFilter);
  const openSend = send(0.3);
  openFilter.connect(output);
  openFilter.connect(openSend);
  const closedHat = hatBuffer('closed');
  const openHat = hatBuffer('open');

  const note = (bank: string, midi: number, destination: Tone.ToneAudioNode, time: number, holdS: number) => {
    const sample = pitchedSample(bank, midi);
    if (sample) playSample(voices, sample.buffer, sample.rate, destination, time, holdS);
  };

  return {
    bass(midi: number, holdS: number, time: number) {
      note('marimba', midi, marimbaLevel, time, holdS);
      note('electric_bass_finger', midi, bassLevel, time, holdS);
    },
    melody(bar: number, keep: number, time: number) {
      if (Math.random() >= keep) return;
      const midi = scaleMidi(MELODY_SCALE, melodyDegree(bar, Math.random()));
      note('celesta', midi, celestaLevel, time, BAR_S / MELODY_SLOTS);
      note('percussive_organ', midi, organLevel, time, BAR_S / MELODY_SLOTS);
    },
    hat(bar: number, keep: number, time: number) {
      if (Math.random() >= keep) return;
      hatFilter.frequency.setValueAtTime(hatCutoff(bar), time);
      playSample(voices, closedHat, 1, hatLevel, time, null);
    },
    openHat(time: number) {
      playSample(voices, openHat, 1, openLevel, time, null);
    },
    dispose() {
      voices.dispose();
      for (const node of [
        bassFilter,
        bassPost,
        bassSend,
        marimbaLevel,
        bassLevel,
        melodyPost,
        melodySend,
        celestaLevel,
        organLevel,
        hatFilter,
        hatLevel,
        hatSend,
        openFilter,
        openLevel,
        openSend,
        closedHat,
        openHat,
        room,
      ]) {
        node.dispose();
      }
    },
  };
}

const playground: Behavior = {
  id: 'playground',
  name: 'Playground',
  description:
    'The playground. A bed of filtered noise under a 24-cycle arrangement in G: marimba and bass alone, then hi-hats, ' +
    'then a celesta and organ melody, then open hats.',
  samples: () => {
    const bass = bassEvents().map((e) => e.midi);
    const melody = melodyNotes();
    return { marimba: bass, electric_bass_finger: bass, celesta: melody, percussive_organ: melody };
  },
  sound:(_context, output) => {
    const bed = createPlaygroundNoise(output);
    const voices = createPlaygroundVoices(output);
    // Each part is its own Tone.Part, looping with the arrangement from the transport's start.
    const loop = { loop: true, loopEnd: PERIOD_S };
    const lines = [
      new Tone.Part({ ...loop, events: bassEvents(), callback: (time, e) => voices.bass(e.midi, e.holdS, time) }),
      new Tone.Part({ ...loop, events: hatEvents(), callback: (time, e) => voices.hat(e.bar, e.keep, time) }),
      new Tone.Part({ ...loop, events: openHatEvents(), callback: (time) => voices.openHat(time) }),
      new Tone.Part({ ...loop, events: melodyEvents(), callback: (time, e) => voices.melody(e.bar, e.keep, time) }),
    ].map((part) => part.start(0));
    return {
      dispose: () => {
        for (const line of lines) line.dispose();
        voices.dispose();
        bed.dispose();
      },
    };
  },
};

export default playground;
