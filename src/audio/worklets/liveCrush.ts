// SPIKE — validates the real-time WorkletProcessingNode + Reanimated SharedValue
// architecture discussed for webAudioShim.ts before committing the full DSP port to
// it. Not a permanent module: either promoted once confirmed on a real device
// (including screen-locked), or removed if the spike fails and the shim falls back
// to the pre-render + OfflineAudioContext plan instead. See CLAUDE.md and
// /home/willie/.claude/plans/rustling-watching-pelican.md for the fuller context.
//
// Per-sample bitcrush math ported from superdough's CrushProcessor, same source as
// ../dsp/crush.ts (see that file for attribution) — expressed here as a persistent
// per-block worklet instead of a one-shot renderer, so `crushAmount` can be
// live-modulated via a Reanimated SharedValue instead of fixed at construction.
//
// `crushAmount` crosses into the worklet runtime by reference (it's a JSI HostObject
// under makeMutable), not by value-copy like a plain captured number would be — see
// the shim design discussion for why that distinction matters.

import type { SharedValue } from 'react-native-reanimated';
import type { AudioContext, WorkletProcessingNode } from 'react-native-audio-api';

export function createLiveCrushNode(
  context: AudioContext,
  crushAmount: SharedValue<number>
): WorkletProcessingNode {
  return context.createWorkletProcessingNode(
    (inputData, outputData, framesToProcess) => {
      'worklet';

      const amount = Math.max(1, crushAmount.value);
      const x = Math.pow(2, amount - 1);

      for (let channel = 0; channel < outputData.length; channel++) {
        const input = inputData[channel];
        const output = outputData[channel];
        for (let n = 0; n < framesToProcess; n++) {
          output[n] = Math.round(input[n] * x) / x;
        }
      }
    },
    'AudioRuntime'
  );
}
