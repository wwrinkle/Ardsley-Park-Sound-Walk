// A from-scratch real-time feedback delay line — NOT a port of superdough's
// feedbackdelay.mjs. That file gets its repeats from a literal graph cycle
// (`this.connect(feedbackGain); feedbackGain.connect(this)`), which works in
// real Web Audio (a DelayNode in the loop guarantees at least one render
// quantum of latency, so cycles are spec-legal) but is unconditionally
// rejected by react-native-audio-api's native graph: confirmed by reading
// `node_modules/react-native-audio-api/common/cpp/audioapi/core/utils/graph/
// HostGraph.hpp`'s `addEdge()` — it does a flat DFS reachability check with
// no special case for a delay-broken cycle, and returns CYCLE_DETECTED for
// *any* cycle. Worse, `AudioNodeHostObject.cpp`'s `connect()` JSI binding
// discards that error entirely, so `.connect()` "succeeds" from JS with no
// exception — the edge is just silently never added. Net effect: the first
// delayed tap plays, but the repeat loop never wires up. See CLAUDE.md for
// the full finding.
//
// This processor sidesteps the problem by keeping its own circular buffer
// and mixing feedback in software, one block at a time — no graph cycle
// involved at all, same pattern as every other stateful processor here
// (crush/ladder/etc.). Registered as its own dedicated node
// (feedbackDelayNode.ts), matching compressorProcessor.ts's approach for
// the same reason: not something superdough constructs via getWorklet().

import type { WorkletProcessorModule } from '../types';

interface FeedbackDelayState {
  buffers: Float32Array[];
  writeIndex: number;
  maxDelaySamples: number;
}

export const feedbackDelayProcessor: WorkletProcessorModule<FeedbackDelayState> = {
  kind: 'effect',
  parameterDescriptors: [
    { name: 'delayTime', defaultValue: 0.25 },
    { name: 'feedback', defaultValue: 0.5 },
    { name: 'wet', defaultValue: 0.5 },
  ],

  // maxDelayTime (seconds) is our own chosen cap, not an upstream value —
  // 2s comfortably covers typical delay-pedal-style use.
  createState: (sampleRate, processorOptions) => {
    const maxDelaySeconds = (processorOptions?.maxDelayTime as number | undefined) ?? 2;
    const maxDelaySamples = Math.max(2, Math.ceil(maxDelaySeconds * sampleRate));
    return {
      buffers: [],
      writeIndex: 0,
      maxDelaySamples,
    };
  },

  process: (state, input, output, params, framesToProcess, sampleRate) => {
    'worklet';

    const channelCount = output.length;
    const maxDelaySamples = state.maxDelaySamples;

    for (let ch = 0; ch < channelCount; ch++) {
      if (state.buffers[ch] === undefined) {
        state.buffers[ch] = new Float32Array(maxDelaySamples);
      }
    }

    let delaySamples = Math.floor(params.delayTime * sampleRate);
    if (delaySamples < 1) delaySamples = 1;
    if (delaySamples > maxDelaySamples - 1) delaySamples = maxDelaySamples - 1;

    const feedback = Math.min(Math.max(params.feedback, 0), 0.995);
    const wet = params.wet;

    let writeIndex = state.writeIndex;

    for (let i = 0; i < framesToProcess; i++) {
      let readIndex = writeIndex - delaySamples;
      if (readIndex < 0) readIndex += maxDelaySamples;

      for (let ch = 0; ch < channelCount; ch++) {
        const buf = state.buffers[ch];
        const delayed = buf[readIndex];
        const inSample = input[ch] ? input[ch][i] : 0;
        buf[writeIndex] = inSample + delayed * feedback;
        output[ch][i] = delayed * wet;
      }

      writeIndex += 1;
      if (writeIndex >= maxDelaySamples) writeIndex = 0;
    }

    state.writeIndex = writeIndex;
  },
};
