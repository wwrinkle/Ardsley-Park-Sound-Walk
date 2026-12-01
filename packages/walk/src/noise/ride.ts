// A synthesized ride cymbal: the analog drum machine's recipe of six square waves at unrelated pitches, kept to the
// highs, with a little noise for the stick, ringing out over about a second and a half. No samples, so nothing to
// license.
import * as Tone from 'tone';
import { perSampleRate } from '../music/perSampleRate';
import { bandpass, filtered, highpass } from './biquad';

const LENGTH_S = 1.6;
// The six squares' pitches, in hertz. Their high harmonics clash into the metallic shimmer.
const PARTIALS_HZ = [205.3, 304.4, 369.6, 522.7, 540, 800];
// The shimmer's band, and how much noise is mixed in.
const BAND_HZ = 7500;
const LOW_CUT_HZ = 3000;
const NOISE = 0.4;
// The ring dies away by 1/e every RING_S; the stick's tick, every TICK_S.
const RING_S = 0.45;
const TICK_S = 0.012;
const TICK = 1.5;
// How loud the whole hit is (RMS), about half the open hat.
const RMS = 0.07;

export function rideSamples(sampleRate: number, random: () => number = Math.random): Float32Array {
  const length = Math.round(LENGTH_S * sampleRate);
  const phases = PARTIALS_HZ.map(() => random());
  const metal = Float32Array.from({ length }, (_, i) => {
    const t = i / sampleRate;
    let sum = 0;
    for (let p = 0; p < PARTIALS_HZ.length; p++)
      sum += Math.sin(2 * Math.PI * (PARTIALS_HZ[p] * t + phases[p])) >= 0 ? 1 : -1;
    return sum / PARTIALS_HZ.length + NOISE * (random() * 2 - 1);
  });
  const nyquistSafe = (hz: number) => Math.min(hz, sampleRate * 0.45);
  const banded = filtered(metal, bandpass(nyquistSafe(BAND_HZ), 0.8, sampleRate));
  const ride = filtered(banded, highpass(nyquistSafe(LOW_CUT_HZ), Math.SQRT1_2, sampleRate));
  let power = 0;
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    // A 1 ms fade in, so the hit doesn't click; the last 50 ms fade to nothing.
    const edges = Math.min(1, t / 0.001, (LENGTH_S - t) / 0.05);
    ride[i] *= edges * (Math.exp(-t / RING_S) + TICK * Math.exp(-t / TICK_S));
    power += ride[i] * ride[i];
  }
  const scale = RMS / Math.sqrt(power / length);
  for (let i = 0; i < length; i++) ride[i] *= scale;
  return ride;
}

const rideFor = perSampleRate((rate) => rideSamples(rate));

// The ride's samples for this context, worked out once.
export function rideBuffer(): Tone.ToneAudioBuffer {
  return new Tone.ToneAudioBuffer().fromArray(rideFor(Tone.getContext().sampleRate));
}
