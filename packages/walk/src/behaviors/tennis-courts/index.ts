import * as Tone from 'tone';
import { createBrownBed } from '../../noise/brownBed';
import { barNumbers } from '../../music/bars';
import { type PatternNote, patternEvents } from '../../music/pattern';
import { scaleMidi } from '../../music/scale';
import { barSeconds, tempo, TRANSPORT_BPM } from '../../music/tempo';
import { wave } from '../../music/wave';
import type { Behavior } from '../types';
import { createBarSwitch } from './barSwitch';
import { type Blocks, overBlocks } from './blocks';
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

// Jogging: two bars of rest, then eight of accordion, whose line picks up where it stopped. Its eight phrases are a
// different length from the bars, so it takes five blocks of ten bars to come back to the start. A phrase is a bar at
// 264 BPM; the blocks and rests are in the transport's bars.
const JOG_BPM = 264;
const PHRASE_S = barSeconds(JOG_BPM);
const BAR_S = barSeconds(TRANSPORT_BPM);
const JOG_BLOCKS: Blocks = { lineS: 8 * PHRASE_S, blockS: 10 * BAR_S, restS: 2 * BAR_S, count: 5 };

const ACCORDION_SCALES = [
  'G3:aeolian',
  'G3:aeolian',
  'D3:phrygian',
  'D3:phrygian',
  'Eb3:lydian',
  'Eb3:lydian',
  'D3:phrygian',
  'F3:mixolydian',
];
const COMP_THIRDS: readonly (readonly number[])[][] = [
  [[0], [10, 12], [10, 12]],
  [[0], [10, 12], [10, 11]],
];

// The accordion's Tone.Part events, an eight-phrase line each for the comp and the melody.
const compEvents = () =>
  ACCORDION_SCALES.flatMap((scale, phrase) =>
    COMP_THIRDS[phrase % 2].flatMap((degrees, step) =>
      degrees.map((degree) => ({
        time: (phrase + step / 3) * PHRASE_S,
        midi: scaleMidi(scale, degree),
        holdS: PHRASE_S / 3,
      })),
    ),
  );

// [degree, start, length], in phrases.
const MELODY: readonly (readonly PatternNote[])[] = [
  [[7, 0, 1]],
  [[7, 0, 1]],
  [[6, 0, 1]],
  [
    [6, 0, 2 / 3],
    [7, 2 / 3, 1 / 3],
  ],
  [
    [8, 0, 2 / 3],
    [9, 2 / 3, 1 / 3],
  ],
  [[9, 0, 1]],
  [
    [8, 0, 2 / 3],
    [9, 2 / 3, 1 / 3],
  ],
  [
    [8, 0, 2 / 3],
    [7, 2 / 3, 1 / 3],
  ],
];

const melodyEvents = () =>
  patternEvents({
    pattern: MELODY,
    bars: barNumbers(0, MELODY.length),
    barS: PHRASE_S,
    scale: 'G4:aeolian',
    clip: 0.95,
  });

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
    const bed = createBrownBed(output);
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
    const jogLines = [compEvents(), melodyEvents()].map(
      (line) =>
        new Tone.Part({
          events: overBlocks(line, JOG_BLOCKS),
          loop: true,
          loopEnd: JOG_BLOCKS.count * JOG_BLOCKS.blockS,
          callback: (time, e) => voices.accordion(e.midi, e.holdS, time),
        }),
    );
    const lines = createBarSwitch(walkLines, jogLines, () => jogging);
    return {
      update: ({ walk }) => {
        jogging = isJogging(walk.avgSpeedMs);
      },
      dispose: () => {
        lines.dispose();
        voices.dispose();
        bed.dispose();
      },
    };
  },
};

export default tennisCourts;
