// Shared types for the real-time worklet shim (see webAudioShim.ts). Each
// registered processor module is the real-time equivalent of one of
// superdough's AudioWorkletProcessor subclasses (worklets.mjs) — same
// parameterDescriptors shape, same per-block process signature (minus the
// multi-input-bus generality superdough's own processors never use: always
// exactly one input bus, one output bus).

export interface ParamDescriptor {
  name: string;
  defaultValue: number;
}

export type ParamValues = { [name: string]: number };

// Called once per render block (~128 frames, matching superdough's own
// `blockSize` — though react-native-audio-api doesn't guarantee that exact
// number, so use framesToProcess, don't hardcode 128).
export type ProcessBlock = (
  input: Float32Array[],
  output: Float32Array[],
  params: ParamValues,
  framesToProcess: number
) => void;

export interface WorkletProcessorModule {
  parameterDescriptors: ParamDescriptor[];
  // Called once per constructed node, matching AudioWorkletProcessor's own
  // constructor() running once per `new AudioWorkletNode(...)` — so any
  // closure state here (e.g. ladder's filter stages) is per-hap, not shared
  // across notes. superdough gets a brand new node per hap.
  createProcessBlock: (sampleRate: number) => ProcessBlock;
}
