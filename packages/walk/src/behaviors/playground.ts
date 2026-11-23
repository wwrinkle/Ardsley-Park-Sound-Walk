import { FdnReverb } from 'rn-web-audio-compat/tone';
import * as Tone from 'tone';
import { pitchedSample } from '../samples';
import { hatBuffer } from './noise/hats';
import { createPlaygroundNoise } from './noise/playground';
import type { Behavior, ZoneOutput } from './types';
import { scaleMidi } from './utils/scale';
import { createTimeline, type TimelineEvent } from './utils/timeline';
import { createVoices, playSample } from './utils/voices';

// The arrangement runs a little faster than the walk's bars.
const SPEED = 1.2;
const BAR_S = 2 / SPEED;

type Part = 'bass' | 'hats' | 'melody' | 'openHats';
const SECTIONS: readonly { bars: number; parts: readonly Part[] }[] = [
  { bars: 4, parts: ['bass'] },
  { bars: 4, parts: ['bass', 'hats'] },
  { bars: 4, parts: ['bass', 'hats', 'melody'] },
  { bars: 8, parts: ['bass', 'hats', 'melody', 'openHats'] },
  { bars: 4, parts: ['bass', 'hats', 'melody'] },
  { bars: 4, parts: ['bass', 'hats'] },
  { bars: 4, parts: ['hats'] },
];
export const PERIOD_S = SECTIONS.reduce((sum, s) => sum + s.bars, 0) * BAR_S;

export type PlaygroundEvent =
  | { kind: 'bass'; midi: number; holdS: number }
  // `bar` is where it falls in the section, `barsPerLoop` how far the section's slow waves move each time round.
  | { kind: 'melody'; bar: number; barsPerLoop: number; keep: number; holdS: number }
  | { kind: 'hat'; bar: number; keep: number }
  | { kind: 'openHat' };

// [degree of G major, start, length], in bars, repeating every four.
const BASS: readonly (readonly (readonly [number, number, number])[])[] = [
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
const BASS_CLIP = 0.9;
const MELODY_SLOTS = 8;
// How often each of a pair of melody slots plays.
const MELODY_KEEP = [0.45, 0.9] as const;

export function playgroundEvents(): TimelineEvent<PlaygroundEvent>[] {
  const events: TimelineEvent<PlaygroundEvent>[] = [];
  let sectionStart = 0;
  for (const { bars, parts } of SECTIONS) {
    const add = (bar: number, value: PlaygroundEvent) => events.push({ atS: (sectionStart + bar) * BAR_S, value });
    for (let b = 0; b < bars; b++) {
      if (parts.includes('bass')) {
        for (const [degree, start, length] of BASS[b % BASS.length]) {
          add(b + start, {
            kind: 'bass',
            midi: scaleMidi('g1:major', degree),
            holdS: length * BAR_S * BASS_CLIP,
          });
        }
      }
      if (parts.includes('hats')) {
        add(b, { kind: 'hat', bar: b, keep: 0.75 });
        add(b + 0.75, { kind: 'hat', bar: b + 0.75, keep: 1 });
        add(b + 0.875, { kind: 'hat', bar: b + 0.875, keep: 1 });
      }
      if (parts.includes('openHats')) {
        add(b + 0.25, { kind: 'openHat' });
        add(b + 0.75, { kind: 'openHat' });
      }
      if (parts.includes('melody')) {
        for (let slot = 0; slot < MELODY_SLOTS; slot++) {
          const bar = b + slot / MELODY_SLOTS;
          add(bar, {
            kind: 'melody',
            bar,
            barsPerLoop: bars,
            keep: MELODY_KEEP[slot % 2],
            holdS: BAR_S / MELODY_SLOTS,
          });
        }
      }
    }
    sectionStart += bars;
  }
  return events.sort((a, b) => a.atS - b.atS);
}

const wave = (bars: number, period: number) => 0.5 + 0.5 * Math.sin((2 * Math.PI * bars) / period);

// The melody wanders around G pentatonic, its range opening and closing with two slow waves.
export function melodyDegree(bar: number, random: number): number {
  const low = -3 - 7 * wave(bar, 16);
  const high = 3 + 7 * wave(bar, 4);
  return Math.ceil(low + random * (high - low));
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
    play(event: PlaygroundEvent, time: number, loop: number) {
      switch (event.kind) {
        case 'bass':
          note('marimba', event.midi, marimbaLevel, time, event.holdS);
          note('electric_bass_finger', event.midi, bassLevel, time, event.holdS);
          break;
        case 'melody': {
          if (Math.random() >= event.keep) break;
          const degree = melodyDegree(event.bar + loop * event.barsPerLoop, Math.random());
          const midi = scaleMidi('g4:pentatonic', degree);
          note('celesta', midi, celestaLevel, time, event.holdS);
          note('percussive_organ', midi, organLevel, time, event.holdS);
          break;
        }
        case 'hat':
          if (Math.random() >= event.keep) break;
          hatFilter.frequency.setValueAtTime(hatCutoff(event.bar), time);
          playSample(voices, closedHat, 1, hatLevel, time, null);
          break;
        case 'openHat':
          playSample(voices, openHat, 1, openLevel, time, null);
          break;
      }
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
  sound: (_context, output) => {
    const bed = createPlaygroundNoise(output);
    const voices = createPlaygroundVoices(output);
    const timeline = createTimeline(playgroundEvents(), PERIOD_S, (event, time, loop) =>
      voices.play(event, time, loop),
    );
    return {
      dispose: () => {
        timeline.dispose();
        voices.dispose();
        bed.dispose();
      },
    };
  },
};

export default playground;
