// A synthesized hand clap, the analog drum machine way: band-passed noise in three quick bursts, the hands not quite
// together, then a short tail. No samples, so nothing to license.
import * as Tone from 'tone';
import { perSampleRate } from '../music/perSampleRate';
import { bandpass, filtered, highpass } from './biquad';

const LENGTH_S = 0.3;
// The bursts start this many seconds in and each dies away by 1/e every BURST_S; the tail starts with the last.
const BURSTS_S = [0, 0.011, 0.022];
const BURST_S = 0.004;
const TAIL_S = 0.05;
const TAIL = 0.6;
const BAND_HZ = 1200;
const LOW_CUT_HZ = 600;
// How loud the whole hit is (RMS).
const RMS = 0.08;

export function clapLevel(t: number): number {
  let level = 0;
  for (const start of BURSTS_S) if (t >= start) level = Math.max(level, Math.exp(-(t - start) / BURST_S));
  const tailStart = BURSTS_S[BURSTS_S.length - 1];
  if (t >= tailStart) level = Math.max(level, TAIL * Math.exp(-(t - tailStart) / TAIL_S));
  return level;
}

export function clapSamples(sampleRate: number, random: () => number = Math.random): Float32Array {
  const length = Math.round(LENGTH_S * sampleRate);
  const noise = Float32Array.from({ length }, () => random() * 2 - 1);
  const banded = filtered(noise, bandpass(BAND_HZ, 1.2, sampleRate));
  const clap = filtered(banded, highpass(LOW_CUT_HZ, Math.SQRT1_2, sampleRate));
  let power = 0;
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    // The last 20 ms fade to nothing.
    clap[i] *= clapLevel(t) * Math.min(1, (LENGTH_S - t) / 0.02);
    power += clap[i] * clap[i];
  }
  const scale = RMS / Math.sqrt(power / length);
  for (let i = 0; i < length; i++) clap[i] *= scale;
  return clap;
}

const clapFor = perSampleRate((rate) => clapSamples(rate));

// The clap's samples for this context, worked out once.
export function clapBuffer(): Tone.ToneAudioBuffer {
  return new Tone.ToneAudioBuffer().fromArray(clapFor(Tone.getContext().sampleRate));
}
