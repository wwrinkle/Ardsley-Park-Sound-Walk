// Ported from @strudel/superdough's CrushProcessor (worklets.mjs), a real-time
// AudioWorkletProcessor — react-native-audio-api (stable npm release) has no
// AudioWorklet support at all, so this re-expresses the same per-sample math
// as a one-shot renderer over a hap's full known duration instead. See
// webAudioShim.ts for how this plugs into superdough's unmodified call site.
//
// superdough itself credits this processor's bitcrush math to dktr0's
// WebDirt (GPLv3): https://github.com/dktr0/WebDirt/blob/5ce3d698362c54d6e1b68acc47eb2955ac62c793/dist/AudioWorklets.js
// Superdough source: https://codeberg.org/uzu/strudel (AGPL-3.0-or-later),
// packages/superdough/worklets.mjs, class CrushProcessor.

import type { DspRenderer } from './types';

export const crush: DspRenderer = (input, params) => {
  const crushAmount = Math.max(1, params.crush ?? 8);
  const x = Math.pow(2, crushAmount - 1);

  return input.map((channel) => {
    const out = new Float32Array(channel.length);
    for (let n = 0; n < channel.length; n++) {
      out[n] = Math.round(channel[n] * x) / x;
    }
    return out;
  });
};
