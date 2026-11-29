import * as Tone from 'tone';
import { createFilteredBed } from '../../noise/filteredBed';
import { barNumbers } from '../../music/bars';
import { type PatternNote, patternEvents } from '../../music/pattern';
import { scaleMidi } from '../../music/scale';
import { barSeconds } from '../../music/tempo';
import { wave } from '../../music/wave';
import type { Behavior } from '../types';
import { createPlaygroundVoices } from './voices';

// The arrangement's tempo, a little faster than the transport's 120.
const BPM = 144;
const BAR_S = barSeconds(BPM);

// The arrangement: marimba and bass alone, then hi-hats, then the melody, then open hats, and out again the same way.
const PERIOD_S = 32 * BAR_S;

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
// [start in bars, probability it plays (0 to 1)].
const HAT_HITS = [
  [0, 0.75],
  [0.75, 1],
  [0.875, 1],
] as const;
const MELODY_SLOTS = 8;
const MELODY_HOLD_S = BAR_S / MELODY_SLOTS;

// Each part's Tone.Part events, over the bars of the arrangement it plays in. `bar` is where a note falls in the
// arrangement, for the slow waves.
const bassEvents = () =>
  patternEvents({ pattern: BASS, bars: barNumbers(0, 28), barS: BAR_S, scale: 'g1:major', clip: 0.9 });

const hatEvents = () =>
  barNumbers(4, 32).flatMap((bar) =>
    HAT_HITS.map(([at, probability]) => ({ time: (bar + at) * BAR_S, bar: bar + at, probability })),
  );

const openHatEvents = () => barNumbers(12, 20).flatMap((bar) => [0.25, 0.75].map((at) => (bar + at) * BAR_S));

const melodyEvents = () =>
  barNumbers(8, 24).flatMap((bar) =>
    Array.from({ length: MELODY_SLOTS }, (_, slot) => ({
      time: (bar + slot / MELODY_SLOTS) * BAR_S,
      bar: bar + slot / MELODY_SLOTS,
      // The probability each of a pair of melody slots plays (0 to 1).
      probability: [0.45, 0.9][slot % 2],
    })),
  );

// The melody wanders around G pentatonic, its range opening and closing with two slow waves.
const melodyRange = (bar: number) => ({ low: -3 - 7 * wave(bar, 16), high: 3 + 7 * wave(bar, 4) });
const MELODY_SCALE = 'g4:pentatonic';

function melodyDegree(bar: number, random: number): number {
  const { low, high } = melodyRange(bar);
  return Math.ceil(low + random * (high - low));
}

// Every note the melody can play (random is in [0, 1), so a degree runs from ceil(low) to at most ceil(high)).
function melodyNotes(): number[] {
  const notes = new Set<number>();
  for (const { bar } of melodyEvents()) {
    const { low, high } = melodyRange(bar);
    for (let degree = Math.ceil(low); degree <= Math.ceil(high); degree++) notes.add(scaleMidi(MELODY_SCALE, degree));
  }
  return [...notes];
}

// The closed hats brighten and darken with a four-bar wave.
const hatCutoff = (bar: number) => 1500 + 2500 * wave(bar, 4);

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
  sound: (_context, output) => {
    const bed = createFilteredBed(output);
    const voices = createPlaygroundVoices(output);
    // Each part is its own Tone.Part, looping with the arrangement from the transport's start.
    const loop = { loop: true, loopEnd: PERIOD_S };
    const lines = [
      new Tone.Part({ ...loop, events: bassEvents(), callback: (time, e) => voices.bass(e.midi, e.holdS, time) }),
      new Tone.Part({
        ...loop,
        events: hatEvents(),
        callback: (time, e) => {
          if (Math.random() < e.probability) voices.hat(hatCutoff(e.bar), time);
        },
      }),
      new Tone.Part({ ...loop, events: openHatEvents(), callback: (time) => voices.openHat(time) }),
      new Tone.Part({
        ...loop,
        events: melodyEvents(),
        callback: (time, e) => {
          if (Math.random() >= e.probability) return;
          voices.melody(scaleMidi(MELODY_SCALE, melodyDegree(e.bar, Math.random())), MELODY_HOLD_S, time);
        },
      }),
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
