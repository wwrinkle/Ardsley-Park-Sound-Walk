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

// TEMPORARY diagnostic (2026-09-24): two on-device builds with echoes still
// silent even after removing the one suspicious `new Float32Array(...)`
// worklet-thread allocation. Rather than guess again, surface real
// call/error counts in the UI — see App.tsx's 'feedback-delay' demo, which
// polls these. Remove once the actual cause is found; not meant to ship.
export const feedbackDelayDebugCallCount: SharedValue<number> = makeMutable(0);
export const feedbackDelayDebugErrorCount: SharedValue<number> = makeMutable(0);
export const feedbackDelayDebugLastOutputSample: SharedValue<number> = makeMutable(-999);
export const feedbackDelayDebugDelaySamples: SharedValue<number> = makeMutable(-1);
export const feedbackDelayDebugPeakAbs: SharedValue<number> = makeMutable(-1);
export const feedbackDelayDebugInputPeak: SharedValue<number> = makeMutable(-1);
export const feedbackDelayDebugInputChannels: SharedValue<number> = makeMutable(-1);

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

    // Local re-bindings of the module-level debug SharedValues — captured
    // into the worklet closure this way (not referenced by their top-level
    // names directly) to match the one confirmed-safe capture pattern
    // documented in CLAUDE.md's crash section. See the TEMPORARY comment
    // above these exports.
    const debugCallCount = feedbackDelayDebugCallCount;
    const debugErrorCount = feedbackDelayDebugErrorCount;
    const debugLastOutputSample = feedbackDelayDebugLastOutputSample;
    const debugDelaySamples = feedbackDelayDebugDelaySamples;
    const debugPeakAbs = feedbackDelayDebugPeakAbs;
    const debugInputPeak = feedbackDelayDebugInputPeak;
    const debugInputChannels = feedbackDelayDebugInputChannels;
    const maxDelaySamplesForDebug = state.maxDelaySamples;

    super(context, 'AudioRuntime', (inputData, outputData, framesToProcess, currentTime) => {
      'worklet';

      debugCallCount.value = debugCallCount.value + 1;
      debugInputChannels.value = inputData.length;

      let inputPeak = 0;
      for (let ch = 0; ch < inputData.length; ch++) {
        for (let n = 0; n < inputData[ch].length; n++) {
          const abs = Math.abs(inputData[ch][n]);
          if (abs > inputPeak) inputPeak = abs;
        }
      }
      if (inputPeak > debugInputPeak.value) debugInputPeak.value = inputPeak;

      const params: ParamValues = {};
      for (let i = 0; i < paramNames.length; i++) {
        const name = paramNames[i];
        params[name] = sharedParams[name].value;
      }

      // Same clamp logic as feedbackDelayProcessor.ts's process() — just for
      // display, so we can confirm the delay length is what we expect
      // rather than something wildly off.
      let computedDelaySamples = Math.floor(params.delayTime * sampleRate);
      if (computedDelaySamples < 1) computedDelaySamples = 1;
      if (computedDelaySamples > maxDelaySamplesForDebug - 1) computedDelaySamples = maxDelaySamplesForDebug - 1;
      debugDelaySamples.value = computedDelaySamples;

      try {
        process(state, inputData, outputData, params, framesToProcess, sampleRate, currentTime);
        if (outputData.length > 0 && outputData[0].length > 0) {
          debugLastOutputSample.value = outputData[0][outputData[0].length - 1];
        }
        let peak = 0;
        for (let ch = 0; ch < outputData.length; ch++) {
          for (let n = 0; n < outputData[ch].length; n++) {
            const abs = Math.abs(outputData[ch][n]);
            if (abs > peak) peak = abs;
          }
        }
        if (peak > debugPeakAbs.value) debugPeakAbs.value = peak;
      } catch {
        debugErrorCount.value = debugErrorCount.value + 1;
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
//
// IMPORTANT ordering requirement for whenever real Strudel/superdough
// integration starts: superdough's actual feedbackdelay.mjs does this
// exact same prototype patch itself, but with its native-DelayNode
// graph-cycle version, which is confirmed broken on react-native-audio-api
// (see CLAUDE.md's "The native graph rejects cycles" section). Whichever
// patch runs LAST wins — so this must be called AFTER superdough's own
// modules have been imported/evaluated, not before or alongside. Getting
// the order wrong means superdough's own patch silently clobbers this one:
// same single-tap-only symptom, no error, and this fix sitting right here
// unused with nothing pointing at why. Consider asserting
// `BaseAudioContext.prototype.createFeedbackDelay === <this function>`
// right before first real use, rather than trusting import order to stay
// correct as the integration code evolves.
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
