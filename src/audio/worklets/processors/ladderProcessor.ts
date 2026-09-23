// Real-time port of superdough's LadderProcessor (worklets.mjs) — see
// ../../dsp/ladder.ts for the one-shot-renderer version this supersedes, and
// for attribution (AGPL, via @strudel/superdough). Registered in
// webAudioShim.ts under the same processor name superdough uses:
// 'ladder-processor'.
//
// State (the four filter stages, per channel) is created once per
// constructed node via createState() — matches the original's constructor()
// semantics: superdough gets a brand new AudioWorkletNode per hap, so filter
// state never leaks between notes. Channel count isn't known until the
// first process call, so the array grows lazily to match.
//
// State is threaded through as an explicit argument, NOT closed over inside
// `process` — an earlier version had `process` returned from a factory
// closing over its own `channels` array, and that crashed on-device: a
// worklet-tagged function whose own closure holds mutable per-instance
// state, captured as a value inside webAudioShim's outer worklet closure,
// threw an uncaught exception on the real-time audio thread (SIGABRT via
// std::terminate — see git history for the crash report). `process` here
// only closes over module-level constants (TWO_PI, fastTanh, clamp), the
// same shape crushProcessor.ts already had confirmed working — all
// per-instance state lives in the `state` argument instead.

import type { WorkletProcessorModule } from '../types';

const TWO_PI = 2 * Math.PI;

// Cheap tanh approximation, same as the original processor (exact form
// matters for matching its output, not just "some" saturation curve).
const fastTanh = (x: number): number => {
  const x2 = x ** 2;
  return (x * (27.0 + x2)) / (27.0 + 9.0 * x2);
};

const clamp = (num: number, min: number, max: number): number => Math.min(Math.max(num, min), max);

interface LadderStage {
  p0: number;
  p1: number;
  p2: number;
  p3: number;
  p32: number;
  p33: number;
  p34: number;
}

const makeStage = (): LadderStage => ({ p0: 0, p1: 0, p2: 0, p3: 0, p32: 0, p33: 0, p34: 0 });

export const ladderProcessor: WorkletProcessorModule<LadderStage[]> = {
  parameterDescriptors: [
    { name: 'frequency', defaultValue: 500 },
    { name: 'q', defaultValue: 1 },
    { name: 'drive', defaultValue: 0.69 },
  ],

  createState: () => [],

  process: (channels, input, output, params, framesToProcess, sampleRate) => {
    'worklet';

    while (channels.length < output.length) {
      channels.push(makeStage());
    }

    const resonance = params.q;
    const drive = clamp(Math.exp(params.drive), 0.1, 2000);

    let cutoff = params.frequency * TWO_PI * (1 / sampleRate);
    cutoff = cutoff > 1 ? 1 : cutoff;

    const k = Math.min(8, resonance * 0.13);
    // drive makeup * resonance volume loss makeup
    const makeupGain = (1 / drive) * Math.min(1.75, 1 + k);

    for (let channel = 0; channel < output.length; channel++) {
      const stage = channels[channel];
      const inChannel = input[channel];
      const outChannel = output[channel];

      for (let n = 0; n < framesToProcess; n++) {
        const stageOut = stage.p3 * 0.360891 + stage.p32 * 0.41729 + stage.p33 * 0.177896 + stage.p34 * 0.0439725;

        stage.p34 = stage.p33;
        stage.p33 = stage.p32;
        stage.p32 = stage.p3;

        stage.p0 += (fastTanh(inChannel[n] * drive - k * stageOut) - fastTanh(stage.p0)) * cutoff;
        stage.p1 += (fastTanh(stage.p0) - fastTanh(stage.p1)) * cutoff;
        stage.p2 += (fastTanh(stage.p1) - fastTanh(stage.p2)) * cutoff;
        stage.p3 += (fastTanh(stage.p2) - fastTanh(stage.p3)) * cutoff;

        outChannel[n] = stageOut * makeupGain;
      }
    }
  },
};
