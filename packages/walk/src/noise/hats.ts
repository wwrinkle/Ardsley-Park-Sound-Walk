// Synthesized hi-hats: shaped noise with a decay curve for each. No samples, so nothing to license.
import * as Tone from 'tone';
import { perSampleRate } from '../music/perSampleRate';
import { bandpass, filtered, lowpass } from './biquad';

export type HatKind = 'closed' | 'open';

// [milliseconds, dB], straight lines in dB between them, and how loud the whole hit is (RMS).
const HATS: Record<HatKind, { envelope: readonly (readonly [number, number])[]; rms: number }> = {
  closed: {
    rms: 0.0984,
    envelope: [
      [0, 0],
      [10, -4],
      [20, -11],
      [30, -19],
      [40, -25],
      [55, -40],
      [80, -45],
      [117, -60],
    ],
  },
  open: {
    rms: 0.1574,
    envelope: [
      [0, 0],
      [55, -5.5],
      [110, -8],
      [200, -9],
      [250, -11.5],
      [300, -14],
      [350, -18],
      [380, -29],
      [400, -41],
      [437, -60],
    ],
  },
};

export function hatLevelDb(kind: HatKind, ms: number): number {
  const points = HATS[kind].envelope;
  for (let i = 1; i < points.length; i++) {
    const [t0, db0] = points[i - 1];
    const [t1, db1] = points[i];
    if (ms <= t1) return db0 + ((db1 - db0) * (ms - t0)) / (t1 - t0);
  }
  return points[points.length - 1][1];
}

export function hatSamples(kind: HatKind, sampleRate: number, random: () => number = Math.random): Float32Array {
  const { envelope, rms } = HATS[kind];
  const length = Math.round((envelope[envelope.length - 1][0] / 1000) * sampleRate);
  const noise = Float32Array.from({ length }, () => random() * 2 - 1);
  // White noise with a metallic lift around 9 kHz, rolled off above 13 kHz.
  const lift = filtered(noise, bandpass(Math.min(9000, sampleRate * 0.45), 1, sampleRate));
  const mixed = noise.map((v, i) => v + lift[i]);
  const hat = filtered(mixed, lowpass(Math.min(13000, sampleRate * 0.45), Math.SQRT1_2, sampleRate));
  let power = 0;
  for (let i = 0; i < length; i++) {
    hat[i] *= 10 ** (hatLevelDb(kind, (i / sampleRate) * 1000) / 20);
    power += hat[i] * hat[i];
  }
  const scale = rms / Math.sqrt(power / length);
  for (let i = 0; i < length; i++) hat[i] *= scale;
  return hat;
}

const hats: Record<HatKind, (sampleRate: number) => Float32Array> = {
  closed: perSampleRate((rate) => hatSamples('closed', rate)),
  open: perSampleRate((rate) => hatSamples('open', rate)),
};
// The hat's samples for this context, worked out once.
export function hatBuffer(kind: HatKind): Tone.ToneAudioBuffer {
  return new Tone.ToneAudioBuffer().fromArray(hats[kind](Tone.getContext().sampleRate));
}
