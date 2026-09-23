// FeedbackDelayNode — real-time worklet version, NOT the graph-cycle trick
// superdough's own feedbackdelay.mjs uses. See feedbackDelayProcessor.ts's
// header for the full finding: react-native-audio-api's native graph
// unconditionally rejects cycles (no special case for a delay-broken one,
// unlike real Web Audio), and silently drops the `.connect()` call that
// would create one rather than throwing — so the original subclass-over-
// DelayNode port here compiled and ran, but never actually produced repeat
// echoes on-device. This file now wraps feedbackDelayProcessor.ts's
// software delay line instead (own circular buffer, feedback mixed
// in-process, no graph cycle at all) — same pattern as compressorNode.ts.
//
// Public shape kept close to the original for existing call sites:
// `new FeedbackDelayNode(context, wet, time, feedback)`, then plain
// `.connect()`/`.disconnect()` (inherited from WorkletProcessingNode, no
// override needed anymore — the node's own output *is* the wet signal,
// same as before, so callers still connect the dry path separately and
// this node's output alongside it). `.delayTime`/`.feedback`/`.wet` are
// live AudioParam-shaped properties if you need to modulate them.

import { WorkletProcessingNode, BaseAudioContext } from 'react-native-audio-api';
import { makeMutable, type SharedValue } from 'react-native-reanimated';
import type { ParamValues } from './types';
import { LiveAudioParam } from './liveAudioParam';
import { feedbackDelayProcessor } from './processors/feedbackDelayProcessor';

export class FeedbackDelayNode extends WorkletProcessingNode {
  readonly delayTime: LiveAudioParam;
  readonly feedback: LiveAudioParam;
  readonly wet: LiveAudioParam;

  constructor(context: BaseAudioContext, wet: number, time: number, feedback: number) {
    const initial: ParamValues = {
      delayTime: time,
      feedback: Math.min(Math.abs(feedback), 0.995),
      wet: Math.abs(wet),
    };

    const sharedParams: Record<string, SharedValue<number>> = {};
    const paramNames: string[] = [];
    for (const descriptor of feedbackDelayProcessor.parameterDescriptors) {
      sharedParams[descriptor.name] = makeMutable(initial[descriptor.name] ?? descriptor.defaultValue);
      paramNames.push(descriptor.name);
    }

    const state = feedbackDelayProcessor.createState(context.sampleRate, undefined);
    const process = feedbackDelayProcessor.process;
    const sampleRate = context.sampleRate;

    super(context, 'AudioRuntime', (inputData, outputData, framesToProcess, currentTime) => {
      'worklet';

      const params: ParamValues = {};
      for (let i = 0; i < paramNames.length; i++) {
        const name = paramNames[i];
        params[name] = sharedParams[name].value;
      }

      try {
        process(state, inputData, outputData, params, framesToProcess, sampleRate, currentTime);
      } catch {
        for (let ch = 0; ch < outputData.length; ch++) {
          outputData[ch].fill(0);
        }
      }
    });

    this.delayTime = new LiveAudioParam(sharedParams.delayTime);
    this.feedback = new LiveAudioParam(sharedParams.feedback);
    this.wet = new LiveAudioParam(sharedParams.wet);
  }
}

// Matches feedbackdelay.mjs's own top-level side effect:
// `BaseAudioContext.prototype.createFeedbackDelay = function(wet, time,
// feedback) { return new FeedbackDelayNode(this, wet, time, feedback); }`.
// Not called automatically anywhere — call once (e.g. alongside
// installWebAudioShim) before any code expects `context.createFeedbackDelay`
// to exist.
export function installFeedbackDelay(): void {
  (BaseAudioContext.prototype as unknown as Record<string, unknown>).createFeedbackDelay = function (
    this: BaseAudioContext,
    wet: number,
    time: number,
    feedback: number
  ) {
    return new FeedbackDelayNode(this, wet, time, feedback);
  };
}
