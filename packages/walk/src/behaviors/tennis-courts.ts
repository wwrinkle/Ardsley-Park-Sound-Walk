import { FdnReverb } from 'rn-web-audio-compat/tone';
import * as Tone from 'tone';
import { pitchedSample } from '../samples';
import { createBrownBed } from './noise/brownBed';
import type { Behavior, ZoneOutput } from './types';
import { midiToHz, scaleMidi } from './utils/scale';
import { createTimeline, type TimelineEvent } from './utils/timeline';
import { createVoices } from './utils/voices';

// Meters per second.
const JOGGING_MS = 1.8;
const CYCLE_S = 2;

export type TennisEvent =
  | { kind: 'ball'; midi: number }
  // `inner` and `innerPerLoop` place the hit on the slow swell of the net's reverb.
  | { kind: 'net'; holdS: number; inner: number; innerPerLoop: number }
  // Some bars end with a burst of eight quick hits in place of one.
  | { kind: 'netFlurry'; holdS: number; inner: number; innerPerLoop: number }
  | { kind: 'accordion'; midi: number; holdS: number };

const byTime = <T>(events: TimelineEvent<T>[]) => events.sort((a, b) => a.atS - b.atS);

// Walking: two bars of net, then eight of ball and net, all slowed by this much.
const WALK_STRETCH = 1.65;
const WALK_BAR_S = CYCLE_S * WALK_STRETCH;
export const WALK_PERIOD_S = 10 * WALK_BAR_S;

// [start in bars, degree]. Two bars, with the last note only on the first three times round.
const BALL_FIGURE = [
  [0, 0],
  [0.125, 4],
  [0.25, 7],
  [0.375, 10],
  [0.5, 12],
  [0.75, 11],
] as const;
const BALL_LAST: readonly [number, number] = [1.875, 7];
const BALL_SCALES = ['Ab2:lydian', 'Ab2:lydian', 'G2:phrygian', 'D2:locrian'];

function ballEvents(): TimelineEvent<TennisEvent>[] {
  const events: TimelineEvent<TennisEvent>[] = [];
  BALL_SCALES.forEach((scale, phrase) => {
    const figure = phrase < 3 ? [...BALL_FIGURE, BALL_LAST] : BALL_FIGURE;
    for (const [at, degree] of figure) {
      events.push({ atS: (2 + phrase * 2 + at) * WALK_BAR_S, value: { kind: 'ball', midi: scaleMidi(scale, degree) } });
    }
  });
  return events;
}

function netEvents(startBar: number, bars: number): TimelineEvent<TennisEvent>[] {
  const events: TimelineEvent<TennisEvent>[] = [];
  for (let beat = 0; beat < bars * 4; beat++) {
    const inner = beat / 4;
    const at = (startBar + inner) * WALK_BAR_S;
    const shared = { inner, innerPerLoop: bars };
    const first = beat % 8 === 7 ? ('netFlurry' as const) : ('net' as const);
    events.push({ atS: at, value: { kind: first, holdS: 0.0625 * WALK_BAR_S, ...shared } });
    events.push({
      atS: at + 0.0625 * WALK_BAR_S,
      value: { kind: 'net', holdS: 0.1875 * WALK_BAR_S, ...shared, inner: inner + 0.0625 },
    });
  }
  return events;
}

export const walkEvents = (): TimelineEvent<TennisEvent>[] =>
  byTime([...netEvents(0, 2), ...netEvents(2, 8), ...ballEvents()]);

// Jogging: two bars of rest, then eight of accordion. Its phrases are a different length from the bars, so it takes
// five times round to come back to the start.
const JOG_BARS = 10;
const JOG_LOOPS = 5;
const JOG_SPEED = 2.2;
export const JOG_PERIOD_S = JOG_BARS * JOG_LOOPS * CYCLE_S;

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
// [degree, start, length], in phrases.
const MELODY: readonly (readonly (readonly [number, number, number])[])[] = [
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
const MELODY_CLIP = 0.95;

export function jogEvents(): TimelineEvent<TennisEvent>[] {
  const events: TimelineEvent<TennisEvent>[] = [];
  for (let loop = 0; loop < JOG_LOOPS; loop++) {
    const from = 8 * loop;
    const to = from + 8;
    const add = (phrase: number, start: number, midi: number, lengthPhrases: number, clip: number) => {
      const bar = (phrase + start) / JOG_SPEED;
      if (bar < from - 1e-9 || bar >= to - 1e-9) return;
      events.push({
        atS: (loop * JOG_BARS + 2 + bar - from) * CYCLE_S,
        value: { kind: 'accordion', midi, holdS: (lengthPhrases / JOG_SPEED) * CYCLE_S * clip },
      });
    };
    for (let phrase = Math.floor(from * JOG_SPEED); phrase < to * JOG_SPEED; phrase++) {
      const scale = ACCORDION_SCALES[phrase % 8];
      COMP_THIRDS[phrase % 2].forEach((degrees, step) => {
        for (const degree of degrees) add(phrase, step / 3, scaleMidi(scale, degree), 1 / 3, 1);
      });
      for (const [degree, start, length] of MELODY[phrase % 8]) {
        add(phrase, start, scaleMidi('G4:aeolian', degree), length, MELODY_CLIP);
      }
    }
  }
  return byTime(events);
}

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
const netRoom = (inner: number) => 0.5 - 0.3 * (0.5 + 0.5 * Math.sin((2 * Math.PI * inner) / 1.5));

// The zone's instruments, sharing one room.
export function createTennisVoices(output: ZoneOutput) {
  const voices = createVoices();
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

  const ball = (midi: number, time: number) => {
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
  };

  const netHit = (time: number, holdS: number, inner: number) => {
    const source = new Tone.ToneBufferSource(noise);
    const amp = new Tone.Gain(0);
    source.chain(amp, netFilter);
    netSend.gain.setValueAtTime(netRoom(inner), time);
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

  const accordion = (midi: number, holdS: number, time: number) => {
    const sample = pitchedSample('accordion', midi);
    if (!sample) return;
    const source = new Tone.ToneBufferSource({ url: sample.buffer, playbackRate: sample.rate });
    const amp = new Tone.Gain(0);
    source.chain(amp, accordionLevel);
    amp.gain.setValueAtTime(0, time);
    amp.gain.linearRampToValueAtTime(1, time + 0.001);
    amp.gain.setValueAtTime(1, time + holdS);
    const end = time + holdS + 0.01;
    amp.gain.linearRampToValueAtTime(0, end);
    source.start(time);
    source.stop(end);
    voices.add([source, amp], end);
  };

  return {
    play(event: TennisEvent, time: number, loop: number) {
      switch (event.kind) {
        case 'ball':
          ball(event.midi, time);
          break;
        case 'net':
          netHit(time, event.holdS, event.inner + loop * event.innerPerLoop);
          break;
        case 'netFlurry': {
          const inner = event.inner + loop * event.innerPerLoop;
          if (Math.random() < 0.5) {
            netHit(time, event.holdS, inner);
          } else {
            const hold = event.holdS / 8;
            for (let i = 0; i < 8; i++) netHit(time + i * hold, hold, inner);
          }
          break;
        }
        case 'accordion':
          accordion(event.midi, event.holdS, time);
          break;
      }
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
  sound: (context, output) => {
    // Above a brisk walk, averaged over the last few seconds (no speed, as on web, counts as walking).
    const isJogging = (speed: number | null) => (speed ?? 0) > JOGGING_MS;
    let jogging = isJogging(context.walk.avgSpeedMs);
    const bed = createBrownBed(output);
    const voices = createTennisVoices(output);
    const walking = createTimeline(walkEvents(), WALK_PERIOD_S, (event, time, loop) => {
      if (!jogging) voices.play(event, time, loop);
    });
    const running = createTimeline(jogEvents(), JOG_PERIOD_S, (event, time, loop) => {
      if (jogging) voices.play(event, time, loop);
    });
    return {
      update: ({ walk }) => {
        jogging = isJogging(walk.avgSpeedMs);
      },
      dispose: () => {
        walking.dispose();
        running.dispose();
        voices.dispose();
        bed.dispose();
      },
    };
  },
};

export default tennisCourts;
