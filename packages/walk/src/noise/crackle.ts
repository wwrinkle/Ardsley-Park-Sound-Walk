// A crackle bed: sparse random clicks, like an old record or a fire, in stereo (each side its own clicks). Most
// clicks are quiet and a few are loud. It's worked out once into an 8-second loop, long enough that its repeats aren't
// heard, and played on a loop at a level the zone sets. No samples, so nothing to license.
import * as Tone from 'tone';
import type { ZoneOutput } from '../behaviors/types';
import { perSampleRate } from '../music/perSampleRate';
import { filtered, highpass } from './biquad';

const LOOP_S = 8;
// How many clicks a second, on each side.
export const CLICKS_PER_S = 25;
// Each click dies away by 1/e every TAIL_S, over TAIL_LENGTH_S.
const TAIL_S = 0.0002;
const TAIL_LENGTH_S = 0.002;
// A click's loudness is random() ** SKEW: higher keeps more of them quiet.
const SKEW = 3;
// Below this the clicks' thump is taken out, leaving the tick.
const HIGHPASS_HZ = 500;
const PEAK = 0.8;
const LEVEL = 0.3;

// One side of the loop: where each click starts (in samples), and the samples.
export function crackleSamples(
  sampleRate: number,
  random: () => number = Math.random,
  clicksPerS = CLICKS_PER_S,
): { starts: number[]; samples: Float32Array } {
  const length = Math.round(LOOP_S * sampleRate);
  const raw = new Float32Array(length);
  const tail = Math.round(TAIL_LENGTH_S * sampleRate);
  const chance = clicksPerS / sampleRate;
  const starts: number[] = [];
  for (let i = 0; i < length; i++) {
    if (random() >= chance) continue;
    starts.push(i);
    const level = random() ** SKEW * (random() < 0.5 ? -1 : 1);
    // Wrapping round the end of the loop, so its seam has no gap.
    for (let j = 0; j < tail; j++) raw[(i + j) % length] += level * Math.exp(-j / (TAIL_S * sampleRate));
  }
  const samples = filtered(raw, highpass(HIGHPASS_HZ, Math.SQRT1_2, sampleRate));
  const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  if (peak > 0) for (let i = 0; i < length; i++) samples[i] *= PEAK / peak;
  return { starts, samples };
}

const loopFor = perSampleRate((rate) => [crackleSamples(rate).samples, crackleSamples(rate).samples]);

export type CrackleBed = {
  // From 0 (silent) to 1, reached over `rampS` seconds.
  setLevel: (level: number, rampS: number) => void;
  dispose: () => void;
};

export function createCrackleBed(output: ZoneOutput, level = 1): CrackleBed {
  const buffer = new Tone.ToneAudioBuffer().fromArray(loopFor(Tone.getContext().sampleRate));
  const player = new Tone.Player({ url: buffer, loop: true });
  const gain = new Tone.Gain(LEVEL * level);
  player.chain(gain, output);
  player.start();
  return {
    setLevel: (next, rampS) => gain.gain.rampTo(LEVEL * next, rampS),
    dispose: () => {
      player.dispose();
      gain.dispose();
      buffer.dispose();
    },
  };
}
