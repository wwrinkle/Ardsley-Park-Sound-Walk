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

// State is threaded through explicitly rather than closed over inside the
// per-block function — see webAudioShim.ts's header comment for why: a
// worklet-tagged function whose OWN closure holds mutable per-instance state
// (e.g. ladder's filter stages), captured as a value inside a DIFFERENT
// worklet function's closure, crashed the app on-device (uncaught exception
// on the real-time audio thread, no JS error text reached any log — see
// git history for the crash report/diagnosis). A stateless function plus
// state-as-argument avoids nesting one worklet closure inside another.
export type ProcessorState = unknown;

// Called once per render block (~128 frames, matching superdough's own
// `blockSize` — though react-native-audio-api doesn't guarantee that exact
// number, so use framesToProcess, don't hardcode 128). sampleRate is passed
// explicitly rather than closed over, for the same reason state is: keeps
// `process` a plain, stateless, already-existing module-level function with
// no per-node closure of its own.
export type ProcessBlock<State = ProcessorState> = (
  state: State,
  input: Float32Array[],
  output: Float32Array[],
  params: ParamValues,
  framesToProcess: number,
  sampleRate: number
) => void;

export interface WorkletProcessorModule<State = ProcessorState> {
  parameterDescriptors: ParamDescriptor[];
  // Called once per constructed node (on the JS thread, at setup time, NOT
  // itself a worklet) — matches AudioWorkletProcessor's own constructor()
  // running once per `new AudioWorkletNode(...)`, so state is per-hap, not
  // shared across notes. superdough gets a brand new node per hap.
  createState: () => State;
  process: ProcessBlock<State>;
}
