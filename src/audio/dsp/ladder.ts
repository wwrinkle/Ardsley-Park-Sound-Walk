// Ported from @strudel/superdough's LadderProcessor (worklets.mjs), a
// real-time AudioWorkletProcessor implementing a Moog-style ladder filter —
// react-native-audio-api (stable npm release) has no AudioWorklet support at
// all, so this re-expresses the same per-sample math as a one-shot renderer
// over a hap's full known duration instead. See webAudioShim.ts for how this
// plugs into superdough's unmodified call site.
//
// Superdough source: https://codeberg.org/uzu/strudel (AGPL-3.0-or-later),
// packages/superdough/worklets.mjs, class LadderProcessor. Each hap gets a
// brand new AudioWorkletNode in superdough's usage (getWorklet() constructs
// one per call), so starting filter state at zero here matches the
// original's constructor() behavior — state is per-hap, not persisted
// across notes.

import type { DspRenderer } from './types';

const TWO_PI = 2 * Math.PI;

// Cheap tanh approximation, same as the original processor (exact form
// matters for matching its output, not just "some" saturation curve).
const fastTanh = (x: number): number => {
  const x2 = x ** 2;
  return (x * (27.0 + x2)) / (27.0 + 9.0 * x2);
};

const clamp = (num: number, min: number, max: number): number => Math.min(Math.max(num, min), max);

export const ladder: DspRenderer = (input, params, sampleRate) => {
  const resonance = params.q ?? 1;
  const drive = clamp(Math.exp(params.drive ?? 0.69), 0.1, 2000);

  let cutoff = (params.frequency ?? 500) * TWO_PI * (1 / sampleRate);
  cutoff = cutoff > 1 ? 1 : cutoff;

  const k = Math.min(8, resonance * 0.13);
  // drive makeup * resonance volume loss makeup
  const makeupgain = (1 / drive) * Math.min(1.75, 1 + k);

  return input.map((channel) => {
    let p0 = 0;
    let p1 = 0;
    let p2 = 0;
    let p3 = 0;
    let p32 = 0;
    let p33 = 0;
    let p34 = 0;

    const out = new Float32Array(channel.length);
    for (let n = 0; n < channel.length; n++) {
      const stageOut = p3 * 0.360891 + p32 * 0.41729 + p33 * 0.177896 + p34 * 0.0439725;

      p34 = p33;
      p33 = p32;
      p32 = p3;

      p0 += (fastTanh(channel[n] * drive - k * stageOut) - fastTanh(p0)) * cutoff;
      p1 += (fastTanh(p0) - fastTanh(p1)) * cutoff;
      p2 += (fastTanh(p1) - fastTanh(p2)) * cutoff;
      p3 += (fastTanh(p2) - fastTanh(p3)) * cutoff;

      out[n] = stageOut * makeupgain;
    }
    return out;
  });
};
