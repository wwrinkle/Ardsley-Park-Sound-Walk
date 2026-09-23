// Verifies (by using it, against react-native-audio-api's real DelayNode
// and BaseAudioContext classes) the exact trick superdough's own
// feedbackdelay.mjs relies on: subclassing a native AudioNode class and
// monkey-patching BaseAudioContext.prototype. Flagged in the original plan
// as "should be easy, no known blocker, just needs doing" — this is that.
// No worklet involved at all (pure JS class mechanics over already-native
// nodes), so none of the real-time-worklet caveats elsewhere in this
// directory apply here.
//
// Faithful copy of feedbackdelay.mjs's actual logic (node_modules/superdough
// — same devDependency the parity tests import from), not a reinterpretation
// — down to overriding `this.connect` as an own-property function that
// redirects to the wet-signal tap, and the `start(t)` method that schedules
// the wet gain's automation relative to the delay time. Not yet exercised
// against a real device — see CLAUDE.md's checklist.

import { DelayNode, BaseAudioContext, type GainNode, type AudioParam } from 'react-native-audio-api';

export class FeedbackDelayNode extends DelayNode {
  readonly feedbackGain: GainNode;
  readonly feedback: AudioParam;
  readonly delayGain: GainNode;

  constructor(context: BaseAudioContext, wet: number, time: number, feedback: number) {
    super(context);

    wet = Math.abs(wet);
    this.delayTime.value = time;

    this.feedbackGain = context.createGain();
    this.feedbackGain.gain.value = Math.min(Math.abs(feedback), 0.995);
    this.feedback = this.feedbackGain.gain;

    this.delayGain = context.createGain();
    this.delayGain.gain.value = wet;

    this.connect(this.feedbackGain);
    this.connect(this.delayGain);
    this.feedbackGain.connect(this);

    // Own-property override, shadowing the inherited AudioNode.connect —
    // downstream connections should hear the wet tap, not the raw delay
    // output (which also feeds the feedback loop internally). Only the
    // AudioNode-target overload is meaningful here, matching the original.
    (this as unknown as { connect: unknown }).connect = (target: Parameters<DelayNode['connect']>[0]) =>
      this.delayGain.connect(target as never);
  }

  start(t: number): void {
    this.delayGain.gain.setValueAtTime(this.delayGain.gain.value, t + this.delayTime.value);
  }
}

// Matches feedbackdelay.mjs's own top-level side effect exactly:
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
