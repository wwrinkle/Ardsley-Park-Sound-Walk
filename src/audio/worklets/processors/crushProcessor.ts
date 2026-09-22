// Real-time port of superdough's CrushProcessor (worklets.mjs) — see
// ../../dsp/crush.ts for the one-shot-renderer version this supersedes, and
// for attribution (dktr0's WebDirt, GPLv3). Registered in webAudioShim.ts
// under the same processor name superdough uses: 'crush-processor'
// (superdough.mjs: `getWorklet(ac, 'crush-processor', { crush: fx.crush })`).
//
// Marked 'worklet' at its definition site (not just the call site) — the
// standard Reanimated/worklets pattern for a function meant to run on a
// worklet runtime when it's defined in a different module than where it's
// installed. Not yet device-verified in this cross-module form — the
// confirmed spike (../liveCrush.ts) had everything inline in one function.

import type { WorkletProcessorModule } from '../types';

export const crushProcessor: WorkletProcessorModule = {
  parameterDescriptors: [{ name: 'crush', defaultValue: 0 }],

  createProcessBlock: () => {
    return (input, output, params, framesToProcess) => {
      'worklet';

      const crush = Math.max(1, params.crush ?? 8);
      const x = Math.pow(2, crush - 1);

      for (let channel = 0; channel < output.length; channel++) {
        const inChannel = input[channel];
        const outChannel = output[channel];
        for (let n = 0; n < framesToProcess; n++) {
          outChannel[n] = Math.round(inChannel[n] * x) / x;
        }
      }
    };
  },
};
