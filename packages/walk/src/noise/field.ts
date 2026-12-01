// The bed of white noise under the fields and courts (softball, baseball, soccer, basketball, hockey), and at half
// volume the open ground between the fields (inter-field east and west), from the Strudel line
//
//   s("white").gain(sine.seg(32).range(0.1, 0.4)).lpf(1000).pan(sine.seg(8).range(0.3, .7))
//
// A Strudel cycle is the transport's bar (2 s). The level steps 32 times a bar through a sine slowed to
// GAIN_PERIOD_BARS (a one-bar swell was too quick), and the pan 8 times a bar through a one-bar sine, each read at the
// start of its step. One looped buffer of noise plays
// throughout; only its level and pan move.
import * as Tone from 'tone';
import type { ZoneOutput } from '../behaviors/types';
import { perSampleRate } from '../music/perSampleRate';
import { barSeconds, TRANSPORT_BPM } from '../music/tempo';
import { wave } from '../music/wave';

const BAR_S = barSeconds(TRANSPORT_BPM);
const GAIN_STEPS = 32;
// How many bars one swell of the level takes.
const GAIN_PERIOD_BARS = 4;
const PAN_STEPS = 8;
const STEP_S = BAR_S / GAIN_STEPS;
const GAIN_MIN = 0.1;
const GAIN_MAX = 0.4;
const PAN_MIN = 0.3;
const PAN_MAX = 0.7;
const CUTOFF_HZ = 1000;
// Strudel's gain, scaled like the playground's bed (filteredBed.ts), so the beds sit at the same level.
const LEVEL = 0.3;

// The gain (Strudel's 0 to 1) and pan (0 left, 1 right) of the `step`-th thirty-second of the transport.
export function fieldStep(step: number): { gain: number; pan: number } {
  const bars = step / GAIN_STEPS;
  const panBars = Math.floor(step / (GAIN_STEPS / PAN_STEPS)) / PAN_STEPS;
  return {
    gain: GAIN_MIN + (GAIN_MAX - GAIN_MIN) * wave(bars, GAIN_PERIOD_BARS),
    pan: PAN_MIN + (PAN_MAX - PAN_MIN) * wave(panBars, 1),
  };
}

const noiseLoop = perSampleRate((sampleRate) =>
  Float32Array.from({ length: 2 * sampleRate }, () => Math.random() * 2 - 1),
);

// `volume` scales the bed's whole level: 0.5 for the open ground between the fields.
export function createFieldBed(output: ZoneOutput, volume = 1): { dispose: () => void } {
  const scale = LEVEL * volume;
  const buffer = new Tone.ToneAudioBuffer().fromArray(noiseLoop(Tone.getContext().sampleRate));
  const player = new Tone.Player({ url: buffer, loop: true });
  const transport = Tone.getTransport();
  // Wherever the transport is as the walker comes in, until the loop's first step.
  const first = fieldStep(Math.floor(transport.seconds / STEP_S));
  const level = new Tone.Gain(scale * first.gain);
  const filter = new Tone.Filter({ type: 'lowpass', frequency: CUTOFF_HZ, Q: 1, rolloff: -12 });
  const panner = new Tone.Panner(first.pan * 2 - 1);
  player.chain(level, filter, panner, output);

  const loop = new Tone.Loop((time) => {
    const { gain, pan } = fieldStep(Math.round(transport.getSecondsAtTime(time) / STEP_S));
    level.gain.setValueAtTime(scale * gain, time);
    panner.pan.setValueAtTime(pan * 2 - 1, time);
  }, '32n').start(0);
  player.start();

  return {
    dispose: () => {
      loop.dispose();
      player.dispose();
      level.dispose();
      filter.dispose();
      panner.dispose();
      buffer.dispose();
    },
  };
}
