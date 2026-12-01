import * as Tone from 'tone';
import { createBrownBed } from '../../noise/brownBed';
import { barNumbers } from '../../music/bars';
import { type PatternNote, patternEvents } from '../../music/pattern';
import { noteMidi, scaleMidi } from '../../music/scale';
import { tempo } from '../../music/tempo';
import { wave } from '../../music/wave';
import type { Behavior, ZoneOutput } from '../types';
import { createBarSwitch } from './barSwitch';
import createVoices from './voices';

// Meters per second.
const JOGGING_MS = 1.8;

// Walking: the net and the ball throughout, at 72 BPM.
const WALK = tempo(72);

// Two bars of net as a Tone.Sequence, one element a beat. Each beat splits into sixteenths: a short hit, a hit held
// through the rest of the beat, and two rests. The last beat's first sixteenth splits again into a flurry of eight,
// which plays only on half the passes; the other half its first hit plays alone, held the whole sixteenth.
const NET_BEAT_S = WALK.beatS;
const SIXTEENTH_S = WALK.sixteenthS;
type NetHit = { holdS: number; flurry?: 'first' | 'rest' };
const SHORT: NetHit = { holdS: SIXTEENTH_S };
const LONG: NetHit = { holdS: 3 * SIXTEENTH_S };
const FLURRY: NetHit[] = Array.from({ length: 8 }, (_, i) => ({
  holdS: SIXTEENTH_S / 8,
  flurry: i === 0 ? 'first' : 'rest',
}));
// A Sequence's nested events: Tone's own type, which it doesn't export.
type SequenceEvents<T> = (T | SequenceEvents<T>)[];
const netBeats = (): SequenceEvents<NetHit | null> =>
  Array.from({ length: 8 }, (_, beat) => [beat === 7 ? FLURRY : SHORT, LONG, null, null]);

// The net line's callback: whether this pass flurries is decided on the flurry's first hit. (Tone skips the rests, but
// its types don't know that.)
function netPlayer(hit: (holdS: number, time: number) => void) {
  let flurrying = false;
  return (time: number, note: NetHit | null) => {
    if (!note) return;
    const { holdS, flurry } = note;
    if (flurry === 'first') flurrying = Math.random() < 0.5;
    if (!flurry || flurrying) hit(holdS, time);
    else if (flurry === 'first') hit(SIXTEENTH_S, time);
  };
}

// The net's reverb swells and falls every one and a half bars.
const netRoom = (bars: number) => 0.5 - 0.3 * wave(bars, 1.5);

// The ball: one figure a scale, each in a bar of its own, with the last note only on the first three times round.
// [start in eighths, degree].
const BALL_FIGURE_A = [
  [0, 0],
  [1, 4],
  [2, 7],
  [3, 10],
  [4, 12],
  [6, 11],
  [7, 7],
] as const;
const BALL_FIGURE_B = BALL_FIGURE_A.slice(0, -1);
const BALL_SCALES = ['Ab2:lydian', 'Ab2:lydian', 'G2:phrygian', 'D2:locrian'] as const;
const BALL_SCALE_S = WALK.bars(1);
const EIGHTH_S = WALK.beatS / 2;

// The ball's Tone.Part events, one scale after another.
const ballEvents = () =>
  BALL_SCALES.flatMap((scale, scaleIndex) =>
    (scaleIndex % 2 === 0 ? BALL_FIGURE_A : BALL_FIGURE_B).map(([at, degree]) => ({
      time: scaleIndex * BALL_SCALE_S + at * EIGHTH_S,
      midi: scaleMidi(scale, degree),
    })),
  );

// Jogging: the accordion's comp and melody, each looping without a break. A phrase is a bar at 116 BPM.
const JOG = tempo(210);
const PHRASE_S = JOG.barS;

// The comp, a phrase each: a bass note, then two chords, a third of the phrase each.
const COMP: readonly (readonly (readonly string[])[])[] = [
  [['G3'], ['C5', 'Eb5'], ['C5', 'Eb5']],
  [['G3'], ['C5', 'Eb5'], ['C5', 'D5']],
  [['D3'], ['G4', 'Bb4'], ['G4', 'Bb4']],
  [['D3'], ['G4', 'Bb4'], ['G4', 'A4']],
  [['Eb3'], ['A4', 'C5'], ['A4', 'C5']],
  [['Eb3'], ['A4', 'C5'], ['A4', 'Bb4']],
  [['D3'], ['G4', 'Bb4'], ['G4', 'Bb4']],
  [['F3'], ['Bb4', 'D5'], ['Bb4', 'C5']],
];

// The comp's Tone.Part events, a phrase per row of COMP.
const compEvents = () =>
  COMP.flatMap((steps, phrase) =>
    steps.flatMap((notes, step) =>
      notes.map((note) => ({
        time: (phrase + step / 3) * PHRASE_S,
        midi: noteMidi(note),
        holdS: PHRASE_S / 3,
      })),
    ),
  );

// [note, start, length], in phrases.
const MELODY: readonly (readonly PatternNote[])[] = [
  [['G5', 0, 1]],
  [['G5', 0, 1]],
  [['F5', 0, 1]],
  [
    ['F5', 0, 2 / 3],
    ['G5', 2 / 3, 1 / 3],
  ],
  [
    ['A5', 0, 2 / 3],
    ['Bb5', 2 / 3, 1 / 3],
  ],
  [['Bb5', 0, 1]],
  [
    ['A5', 0, 2 / 3],
    ['Bb5', 2 / 3, 1 / 3],
  ],
  [
    ['A5', 0, 2 / 3],
    ['G5', 2 / 3, 1 / 3],
  ],
  // bar 5
  [['G5', 0, 1]],
  [['G5', 0, 1]],
  [
    ['F5', 0, 2 / 3],
    ['G5', 2 / 3, 1 / 3],
  ],
  [
    ['F5', 0, 2 / 3],
    ['G5', 2 / 3, 1 / 3],
  ],
  [
    ['A5', 0, 2 / 3],
    ['Bb5', 2 / 3, 1 / 3],
  ],
  [['Bb5', 0, 1]],
  [
    ['A5', 0, 2 / 3],
    ['Bb5', 2 / 3, 1 / 3],
  ],
  [['Bb5', 0, 2 / 3]],
];

const melodyEvents = () =>
  patternEvents({
    pattern: MELODY,
    bars: barNumbers(0, MELODY.length),
    barS: PHRASE_S,
    clip: 0.95,
  });

// While jogging, the bed swells between 0.375 and 1.625 times its level, once every two phrases; walking, it
// stays at its level. The LFO runs throughout, and the switch fades its depth in or out over a beat.
const JOG_SWELL = { min: 0.375, max: 1.625, periodS: 2 * PHRASE_S, fadeS: JOG.beatS };

// A gain for the bed to play through, swelling while jogging. `line` goes in with the jogging lines.
function createJogSwell(output: ZoneOutput) {
  const level = new Tone.Gain(1);
  level.connect(output);
  const swell = new Tone.LFO({
    frequency: 1 / JOG_SWELL.periodS,
    min: JOG_SWELL.min,
    max: JOG_SWELL.max,
    amplitude: 0,
  });
  swell.connect(level.gain);
  swell.start();
  const depthTo = (depth: number, at: string) => swell.amplitude.linearRampTo(depth, JOG_SWELL.fadeS, at);
  return {
    input: level,
    line: { start: (at: string) => depthTo(1, at), stop: (at: string) => depthTo(0, at), dispose: () => {} },
    dispose: () => {
      swell.dispose();
      level.dispose();
    },
  };
}

// Above a brisk walk, averaged over the last few seconds (no speed, as on web, counts as walking).
const isJogging = (speed: number | null) => (speed ?? 0) > JOGGING_MS;

const tennisCourts: Behavior = {
  id: 'tennis-courts',
  name: 'Tennis courts',
  description:
    'Both tennis courts, as one zone. A bed of noise under net and ball lines; above a brisk walk (1.8 m/s average), accordion lines instead.',
  samples: () => ({ accordion: [...compEvents(), ...melodyEvents()].map((e) => e.midi) }),
  sound: (context, output) => {
    let jogging = isJogging(context.walk.avgSpeedMs);
    const jogSwell = createJogSwell(output);
    const bed = createBrownBed(jogSwell.input);
    const voices = createVoices(output);
    const transport = Tone.getTransport();
    // Each line is its own looping Tone.Part. Only the walking lines or the jogging lines run at a time.
    const walkLines = [
      new Tone.Sequence<NetHit | null>({
        events: netBeats(),
        subdivision: NET_BEAT_S,
        loop: true,
        // The swell follows the transport, in bars.
        callback: netPlayer((holdS, time) =>
          voices.net(holdS, netRoom(WALK.barsAt(transport.getSecondsAtTime(time))), time),
        ),
      }),
      new Tone.Part({
        events: ballEvents(),
        loop: true,
        loopEnd: BALL_SCALES.length * BALL_SCALE_S,
        callback: (time, e) => voices.ball(e.midi, time),
      }),
    ];
    // Each loops over its own phrases, so if they differ in length, they drift against each other.
    const jogLines = [
      { events: compEvents(), phrases: COMP.length },
      { events: melodyEvents(), phrases: MELODY.length },
    ].map(
      ({ events, phrases }) =>
        new Tone.Part({
          events,
          loop: true,
          loopEnd: phrases * PHRASE_S,
          callback: (time, e) => voices.accordion(e.midi, e.holdS, time),
        }),
    );
    const lines = createBarSwitch(walkLines, [...jogLines, jogSwell.line], () => jogging);
    return {
      update: ({ walk }) => {
        jogging = isJogging(walk.avgSpeedMs);
      },
      dispose: () => {
        lines.dispose();
        voices.dispose();
        bed.dispose();
        jogSwell.dispose();
      },
    };
  },
};

export default tennisCourts;
