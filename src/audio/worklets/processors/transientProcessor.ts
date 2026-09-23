// Real-time port of superdough's TransientProcessor (worklets.mjs) — an
// attack/sustain transient shaper (envelope-follower based), effect-style.
// Registered in webAudioShim.ts as 'transient-processor'.
//
// Unlike every other processor here, the original has NO live AudioParams
// at all (`parameterDescriptors` is `[]`) — every setting comes from
// processorOptions, fixed at construction. Coefficients derived from
// sampleRate (timeToCoeff) are computed once in createState, matching the
// original computing them once in its constructor.

import type { WorkletProcessorModule } from '../types';

interface TransientState {
  attackCoeff: number;
  sustainCoeff: number;
  gainCoeff: number;
  attackAmt: number;
  sustainAmt: number;
  scaling: number;
  mix: number;
  begin: number;
  end: number;
  avgGain: number;
  attackEnv: number[];
  sustainEnv: number[];
}

interface TransientProcessorOptions {
  attackTime?: number;
  sustainTime?: number;
  attack?: number;
  sustain?: number;
  sensitivity?: number;
  mix?: number;
  begin?: number;
  end?: number;
}

export const transientProcessor: WorkletProcessorModule<TransientState> = {
  kind: 'effect',
  parameterDescriptors: [],

  createState: (sampleRate, processorOptions) => {
    const options = (processorOptions ?? {}) as TransientProcessorOptions;
    const invSampleRate = 1 / sampleRate;
    const timeToCoeff = (t: number): number => 1 - Math.exp(-invSampleRate / t);

    const attackTime = Math.min(Math.max(options.attackTime ?? 0.003, 0.0005), 0.05);
    const sustainTime = Math.min(Math.max(options.sustainTime ?? 0.08, 0.01), 0.5);

    return {
      attackCoeff: timeToCoeff(attackTime),
      sustainCoeff: timeToCoeff(sustainTime),
      gainCoeff: timeToCoeff(0.2),
      attackAmt: Math.min(Math.max(options.attack ?? 0, -1), 1),
      sustainAmt: Math.min(Math.max(options.sustain ?? 0, -1), 1),
      scaling: 0.5 + 5 * Math.min(Math.max(options.sensitivity ?? 0.1, 0), 1),
      mix: Math.min(Math.max(options.mix ?? 1, 0), 1),
      begin: options.begin ?? 0,
      end: options.end ?? 0,
      avgGain: 1,
      attackEnv: [0, 0],
      sustainEnv: [0, 0],
    };
  },

  process: (state, input, output, _params, framesToProcess, _sampleRate, currentTime) => {
    'worklet';

    if (currentTime >= state.end) {
      for (let channel = 0; channel < output.length; channel++) {
        output[channel].fill(0);
      }
      return;
    }
    if (currentTime <= state.begin) {
      for (let channel = 0; channel < output.length; channel++) {
        output[channel].fill(0);
      }
      return;
    }

    const lerp = (a: number, b: number, n: number): number => n * (b - a) + a;
    const dbToLin = (db: number): number => Math.pow(10, db / 20);

    const channels = input.length;
    while (state.attackEnv.length < channels) {
      state.attackEnv.push(0);
      state.sustainEnv.push(0);
    }

    let avgGain = state.avgGain;
    for (let ch = 0; ch < channels; ch++) {
      let attEnv = state.attackEnv[ch];
      let susEnv = state.sustainEnv[ch];
      const inChannel = input[ch];
      const outChannel = output[ch];

      for (let n = 0; n < framesToProcess; n++) {
        const sample = inChannel[n];
        const x = Math.abs(sample);
        attEnv = lerp(attEnv, x, state.attackCoeff);
        susEnv = lerp(susEnv, x, state.sustainCoeff);
        const peakiness = Math.min(Math.max((state.scaling * (attEnv - susEnv)) / (susEnv + 1e-6), -1.5), 1.5);
        const attScale = peakiness > 0 ? peakiness : 0;
        const susScale = peakiness < 0 ? -peakiness : 0;
        const attackGain = dbToLin(state.attackAmt * attScale * 18);
        const sustainGain = dbToLin(state.sustainAmt * susScale * 36);
        const gain = Math.min(Math.max(attackGain * sustainGain, 0), 8);
        avgGain = lerp(avgGain, gain, state.gainCoeff);
        const makeup = avgGain > 1e-3 ? 1 / avgGain : 1;
        const wet = sample * gain * makeup;
        let y = lerp(sample, wet, state.mix);
        y /= 1 + Math.abs(y);
        outChannel[n] = y;
      }
      state.attackEnv[ch] = attEnv;
      state.sustainEnv[ch] = susEnv;
    }
    state.avgGain = avgGain;
  },
};
