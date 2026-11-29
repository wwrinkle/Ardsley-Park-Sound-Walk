import { FdnReverb } from 'rn-web-audio-compat/tone';
import * as Tone from 'tone';
import { pitchedSample } from '../samples';
import { createBrownBed } from './noise/brownBed';
import type { Behavior, ZoneOutput } from './types';
import { barNumbers } from './utils/bars';
import { type PatternNote, patternEvents } from './utils/pattern';
import { midiToHz, scaleMidi } from './utils/scale';
import { createVoices, playSample } from './utils/voices';

// Meters per second.
const JOGGING_MS = 1.8;
const CYCLE_S = 2;

// Walking: the net throughout, and the ball from the third of every ten bars, all slowed by this much.
const WALK_STRETCH = 1.65;
const WALK_BAR_S = CYCLE_S * WALK_STRETCH;
export const WALK_PERIOD_S = 10 * WALK_BAR_S;

// Two bars of net as a Tone.Sequence, one element a beat. Each beat splits into sixteenths: a short hit, a hit held
// through the rest of the beat, and two rests. The last beat's first sixteenth splits again into a flurry of eight,
// which plays only on half the passes; the other half its first hit plays alone, held the whole sixteenth.
export const NET_BEAT_S = WALK_BAR_S / 4;
const SIXTEENTH_S = NET_BEAT_S / 4;
export type NetHit = { holdS: number; flurry?: 'first' | 'rest' };
const SHORT: NetHit = { holdS: SIXTEENTH_S };
const LONG: NetHit = { holdS: 3 * SIXTEENTH_S };
const FLURRY: NetHit[] = Array.from({ length: 8 }, (_, i) => ({
  holdS: SIXTEENTH_S / 8,
  flurry: i === 0 ? 'first' : 'rest',
}));
// A Sequence's nested events: Tone's own type, which it doesn't export.
type SequenceEvents<T> = (T | SequenceEvents<T>)[];
export const netBeats = (): SequenceEvents<NetHit | null> =>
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

// [start in bars, degree]. Two bars, with the last note only on the first three times round.
const BALL_FIGURE = [
  [0, 0],
  [0.5, 4],
  [0.5, 7],
  [0.5, 10],
  [1, 12],
] as const;
const BALL_FIGURE_END = [
  [3.5, 11],
  [0.5, 7],
] as const;
const BALL_FIGURE_END_LAST = [[4, 11]] as const;
const BALL_SCALES = ['Ab2:lydian', 'Ab2:lydian', 'G2:phrygian', 'D2:locrian'] as const;

// The ball's Tone.Part events, over the whole walking period.
export const ballEvents = () =>
  BALL_SCALES.flatMap((scale, phrase) =>
    [...BALL_FIGURE, ...(phrase < 3 ? BALL_FIGURE_END : BALL_FIGURE_END_LAST)].map(([at, degree]) => ({
      time: (2 + phrase * 2 + at) * WALK_BAR_S,
      midi: scaleMidi(scale, degree),
    })),
  );

// Jogging: two bars of rest, then eight of accordion, whose line picks up where it stopped. Its eight phrases are a
// different length from the bars, so it takes five blocks of ten bars to come back to the start.
const JOG_SPEED = 2.2;
const PHRASE_S = CYCLE_S / JOG_SPEED;
const JOG_LINE_S = 8 * PHRASE_S;
const JOG_BLOCK_S = 10 * CYCLE_S;
const JOG_REST_S = 2 * CYCLE_S;
const JOG_PLAY_S = JOG_BLOCK_S - JOG_REST_S;
const JOG_BLOCKS = 5;

// One line's notes laid out over all five blocks: the line runs only while a block plays, and pauses through the rests.
// A note on a block's edge goes in the later block, whatever floating-point error does.
function overJogBlocks<T extends { time: number }>(line: T[]): T[] {
  const events: T[] = [];
  for (let block = 0; block < JOG_BLOCKS; block++) {
    const fromS = block * JOG_PLAY_S;
    for (let round = Math.floor(fromS / JOG_LINE_S); round * JOG_LINE_S < fromS + JOG_PLAY_S; round++) {
      for (const note of line) {
        const atS = round * JOG_LINE_S + note.time - fromS;
        if (atS > -1e-9 && atS < JOG_PLAY_S - 1e-9) {
          events.push({ ...note, time: block * JOG_BLOCK_S + JOG_REST_S + atS });
        }
      }
    }
  }
  return events;
}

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
export const compEvents = () =>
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

export const melodyEvents = () =>
  patternEvents({
    pattern: MELODY,
    bars: barNumbers(0, MELODY.length),
    barS: PHRASE_S,
    scale: 'G4:aeolian',
    clip: 0.95,
  });

// The same short burst of white noise for every net hit, which is what makes it sound like one net.
const NET_NOISE_S = 0.1;
const netNoises = new Map<number, Float32Array>();
function netNoise(sampleRate: number) {
  let noise = netNoises.get(sampleRate);
  if (!noise) {
    noise = Float32Array.from({ length: Math.round(NET_NOISE_S * sampleRate) }, () => Math.random() * 2 - 1);
    netNoises.set(sampleRate, noise);
  }
  return noise;
}

const randomLevel = () => 0.3 * (0.4 + Math.random() * 0.3);
// The net's reverb swells and falls every one and a half bars.
const netRoom = (bars: number) => 0.5 - 0.3 * (0.5 + 0.5 * Math.sin((2 * Math.PI * bars) / 1.5));

// The zone's instruments, sharing one room.
export function createTennisVoices(output: ZoneOutput) {
  const voices = createVoices();
  const transport = Tone.getTransport();
  const room = new FdnReverb({ decay: 2, lowpass: 15000, damping: 1000, wet: 1 });
  room.connect(output);

  const ballBus = new Tone.Gain(1);
  const ballSend = new Tone.Gain(0.12);
  ballBus.connect(output);
  ballBus.chain(ballSend, room);

  const netFilter = new Tone.Filter({ type: 'bandpass', frequency: midiToHz(92), Q: 3.7, rolloff: -12 });
  const netSend = new Tone.Gain(0.35);
  netFilter.connect(output);
  netFilter.chain(netSend, room);
  const noise = new Tone.ToneAudioBuffer().fromArray(netNoise(Tone.getContext().sampleRate));

  const accordionLevel = new Tone.Gain(0.05 * 1.5);
  const accordionFilter = new Tone.Filter({ type: 'lowpass', frequency: 1345, Q: 1, rolloff: -12 });
  const accordionSend = new Tone.Gain(0.2);
  accordionLevel.connect(accordionFilter);
  accordionFilter.connect(output);
  accordionFilter.chain(accordionSend, room);

  const netHit = (time: number, holdS: number, send: number) => {
    const source = new Tone.ToneBufferSource(noise);
    const amp = new Tone.Gain(0);
    source.chain(amp, netFilter);
    netSend.gain.setValueAtTime(send, time);
    const level = randomLevel();
    const decay = 0.05;
    const reached = holdS < decay ? 1 - holdS / decay : 0;
    amp.gain.setValueAtTime(0, time);
    amp.gain.linearRampToValueAtTime(level, time + 0.001);
    amp.gain.linearRampToValueAtTime(level * reached, time + Math.min(holdS, decay));
    const end = time + Math.min(holdS, decay) + 0.01;
    amp.gain.linearRampToValueAtTime(0, end);
    source.start(time);
    source.stop(end);
    voices.add([source, amp], end);
  };

  return {
    ball(midi: number, time: number) {
      const osc = new Tone.Oscillator(midiToHz(midi), 'sine');
      const amp = new Tone.Gain(0);
      osc.chain(amp, ballBus);
      // A quick pitch drop of 9.4 semitones is the bounce.
      osc.detune.setValueAtTime(940, time);
      osc.detune.linearRampToValueAtTime(0, time + 0.023);
      const level = randomLevel();
      amp.gain.setValueAtTime(0, time);
      amp.gain.linearRampToValueAtTime(level, time + 0.001);
      amp.gain.linearRampToValueAtTime(0, time + 0.016);
      const end = time + 0.03;
      osc.start(time).stop(end);
      voices.add([osc, amp], end);
    },
    net(holdS: number, time: number) {
      // The swell follows the transport, in bars.
      netHit(time, holdS, netRoom(transport.getSecondsAtTime(time) / WALK_BAR_S));
    },
    accordion(midi: number, holdS: number, time: number) {
      const sample = pitchedSample('accordion', midi);
      if (sample) playSample(voices, sample.buffer, sample.rate, accordionLevel, time, holdS);
    },
    dispose() {
      voices.dispose();
      for (const node of [
        ballBus,
        ballSend,
        netFilter,
        netSend,
        accordionLevel,
        accordionFilter,
        accordionSend,
        room,
      ]) {
        node.dispose();
      }
      noise.dispose();
    },
  };
}

const tennisCourts: Behavior = {
  id: 'tennis-courts',
  name: 'Tennis courts',
  description:
    'Both tennis courts, as one zone. A bed of noise under net and ball lines; above a brisk walk (1.8 m/s average), accordion lines instead.',
  samples: () => ({ accordion: [...compEvents(), ...melodyEvents()].map((e) => e.midi) }),
  sound: (context, output) => {
    // Above a brisk walk, averaged over the last few seconds (no speed, as on web, counts as walking).
    const isJogging = (speed: number | null) => (speed ?? 0) > JOGGING_MS;
    let jogging = isJogging(context.walk.avgSpeedMs);
    const bed = createBrownBed(output);
    const voices = createTennisVoices(output);
    // Each line is its own looping Tone.Part. Only the walking lines or the jogging lines run at a time.
    const walkLines = [
      new Tone.Sequence<NetHit | null>({
        events: netBeats(),
        subdivision: NET_BEAT_S,
        loop: true,
        callback: netPlayer(voices.net),
      }),
      new Tone.Part({
        events: ballEvents(),
        loop: true,
        loopEnd: WALK_PERIOD_S,
        callback: (time, e) => voices.ball(e.midi, time),
      }),
    ];
    const jogLines = [compEvents(), melodyEvents()].map(
      (line) =>
        new Tone.Part({
          events: overJogBlocks(line),
          loop: true,
          loopEnd: JOG_BLOCKS * JOG_BLOCK_S,
          callback: (time, e) => voices.accordion(e.midi, e.holdS, time),
        }),
    );

    // A switch happens on a bar line: the old lines stop there and the new ones start from their beginning. Tone's
    // `cancel` doesn't reschedule a Part's notes, so a switch is never left waiting to be undone. Instead it is decided
    // half a bar ahead, once a bar, from whatever pace the walker has then.
    const transport = Tone.getTransport();
    const barTicks = transport.toTicks('1m');
    let playing: boolean | null = null;
    const switchOnBarAfter = (ticks: number) => {
      if (playing === jogging) return;
      const at = `${Math.ceil(ticks / barTicks) * barTicks}i`;
      for (const line of jogging ? walkLines : jogLines) line.stop(at);
      for (const line of jogging ? jogLines : walkLines) line.start(at);
      playing = jogging;
    };
    switchOnBarAfter(transport.ticks);
    const switcher = new Tone.Loop((time) => switchOnBarAfter(transport.getTicksAtTime(time)), '1m').start('2n');
    const lines = [switcher, ...walkLines, ...jogLines];
    return {
      update: ({ walk }) => {
        jogging = isJogging(walk.avgSpeedMs);
      },
      dispose: () => {
        for (const line of lines) line.dispose();
        voices.dispose();
        bed.dispose();
      },
    };
  },
};

export default tennisCourts;
