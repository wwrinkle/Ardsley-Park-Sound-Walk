import { FdnReverb } from 'rn-web-audio-compat/tone';
import * as Tone from 'tone';
import { createBrownBed } from './noise/brownBed';
import type { Behavior, ZoneOutput } from './types';
import { weightedChoice } from './utils/choose';
import { midiToHz, scaleMidi } from './utils/scale';
import { getTempIndex } from './utils/weather';

// From coldest to hottest.
const bellScales = [
  'e1:major:pentatonic',
  'db1:major:pentatonic',
  'g2:major',
  'ab2:major',
  'e1:minor:pentatonic',
  'a2:minor:pentatonic',
  'eb1:chromatic',
];

// What each bar plays: a degree of the scale, or nothing most of the time.
const BELL_STEPS: readonly (readonly [number | null, number])[] = [
  [0, 3],
  [1, 1],
  [2, 3],
  [3, 1],
  [null, 22],
];
// The modulator's ratio to the note, a little detuned half the time.
const HARMONICITIES = [3.95, 4] as const;
const FM_DEPTH = 5.5;
const BELL_LEVEL = 0.24;
// A bell is held for a bar, then rings out.
const HOLD_S = 2;
const RING_S = 4;
// Where the brightness has fallen to by the end of the hold. It then drops away quickly, leaving a plain sine.
const FM_AT_HOLD = 0.101;
const FM_FLOOR = 0.001;
const FM_DROP_S = 0.01;
const ATTACK_S = 0.001;

// The bells' voices and their room, connected to `output`. Each note is its own short-lived FM pair: Tone's FMSynth
// can't do this brightness curve, whose exponential decay lasts the whole bar.
export function createBells(output: ZoneOutput) {
  const level = new Tone.Gain(BELL_LEVEL);
  const filter = new Tone.Filter({ type: 'lowpass', frequency: 100, Q: 1, rolloff: -12 });
  const send = new Tone.Gain(0.8);
  const room = new FdnReverb({ decay: 3, lowpass: 15000, damping: 1000, wet: 1 });
  level.connect(filter);
  filter.connect(output);
  filter.chain(send, room, output);
  const ringing = new Set<() => void>();

  return {
    play(midi: number, time: number, harmonicityIndex: number) {
      const hz = midiToHz(midi);
      const modulatorHz = hz * HARMONICITIES[harmonicityIndex];
      const carrier = new Tone.Oscillator(hz, 'sine');
      const amp = new Tone.Gain(0);
      const modulator = new Tone.Oscillator(modulatorHz, 'sine');
      const brightness = new Tone.Gain(FM_FLOOR);
      const depth = new Tone.Gain(FM_DEPTH * modulatorHz);
      modulator.chain(brightness, depth);
      depth.connect(carrier.frequency);
      carrier.chain(amp, level);

      const holdEnd = time + HOLD_S;
      const end = holdEnd + RING_S;
      amp.gain.setValueAtTime(0, time);
      amp.gain.linearRampToValueAtTime(1, time + ATTACK_S);
      amp.gain.linearRampToValueAtTime(0.5, holdEnd);
      amp.gain.linearRampToValueAtTime(0, end);
      brightness.gain.setValueAtTime(FM_FLOOR, time);
      brightness.gain.exponentialRampToValueAtTime(1, time + ATTACK_S);
      brightness.gain.exponentialRampToValueAtTime(FM_AT_HOLD, holdEnd);
      brightness.gain.exponentialRampToValueAtTime(FM_FLOOR, holdEnd + FM_DROP_S);
      carrier.start(time).stop(end);
      modulator.start(time).stop(end);

      const release = () => {
        if (!ringing.delete(release)) return;
        for (const node of [carrier, amp, modulator, brightness, depth]) node.dispose();
      };
      ringing.add(release);
      const context = Tone.getContext();
      context.setTimeout(release, end + 0.1 - context.currentTime);
    },
    dispose() {
      for (const release of [...ringing]) release();
      level.dispose();
      filter.dispose();
      send.dispose();
      room.dispose();
    },
  };
}

// The scale for this temperature, or null until the weather arrives.
export function bellScale(temperatureC: number | null | undefined): string | null {
  if (typeof temperatureC !== 'number') return null;
  return bellScales[getTempIndex(temperatureC, bellScales.length)];
}

const benches: Behavior = {
  id: 'benches',
  name: 'Benches',
  description:
    'The corner between the tennis courts and the park edge, along Jefferson and Central Avenues. A bed of noise under sparse FM bells, whose scale follows the temperature (no bells until the weather arrives).',
  sound: (context, output) => {
    const bed = createBrownBed(output);
    const bells = createBells(output);
    let scale = bellScale(context.walk.weather?.temperatureC);
    const loop = new Tone.Loop((time) => {
      if (!scale) return;
      const step = weightedChoice(BELL_STEPS);
      if (step === null) return;
      bells.play(scaleMidi(scale, step), time, Math.random() < 0.5 ? 0 : 1);
    }, '1m').start(0);
    return {
      update: ({ walk }) => {
        scale = bellScale(walk.weather?.temperatureC);
      },
      dispose: () => {
        loop.dispose();
        bells.dispose();
        bed.dispose();
      },
    };
  },
};

export default benches;
