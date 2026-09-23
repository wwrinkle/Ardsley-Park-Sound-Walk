// The AudioWorkletNode-shaped shim matching superdough's getWorklet() call
// contract (helpers.mjs): `new AudioWorkletNode(ac, processorName, config)`,
// then `node.parameters.get(key).value = value` for each param. Backed by
// react-native-audio-api's real-time WorkletProcessingNode — see CLAUDE.md's
// "chosen architecture" section for why this replaces the earlier
// pre-render + OfflineAudioContext plan. The underlying mechanism (a plain
// bitcrush, inline in one function) is confirmed working through a real
// screen-lock test — see ./liveCrush.ts. This file generalizes that into a
// registry so each processor lives in its own module.
//
// Not yet wired up as a global: superdough's own unmodified source would
// need `globalThis.AudioWorkletNode = AudioWorkletNode` and a stubbed
// `context.audioWorklet.addModule()` before it runs, plus Strudel/superdough
// actually integrated into the app (still not done — see CLAUDE.md Status).
// This class is usable directly by app code in the meantime, the same way
// liveCrush.ts was used in the spike.
//
// DEVICE-VERIFIED FINDING (2026-09-22): an earlier version of this file had
// each registered module return its per-block function from a factory
// (`createProcessBlock()`), closing over its own per-instance state (e.g.
// ladder's filter stages). That crashed the app on-device — SIGABRT via
// std::terminate, an uncaught exception on the real-time audio thread's
// unguarded call path (WorkletsRunner::executeOnRuntimeUnsafe has no JS
// error reporting at all, so nothing reached any log; diagnosed from the
// native crash report's call stack instead). crushProcessor (no per-
// instance state) worked; ladderProcessor (stateful) didn't — the
// suspected culprit is a worklet-tagged function whose own closure holds
// mutable state, captured as a value inside ANOTHER worklet function's
// closure. Fixed by threading state through explicitly instead (see
// types.ts and processors/ladderProcessor.ts) — process() is now always a
// plain, already-existing module-level function with no per-node closure
// of its own, the same shape crush already had. Also wrapped the actual
// per-block call in try/catch below regardless: an uncaught exception here
// crashes the WHOLE APP with no error output, so that's worth guarding
// against unconditionally, not just for this specific bug.
//
// KNOWN GAP: real Web Audio's AudioWorkletNode unifies source-style
// processors (no input, e.g. superdough's supersaw-oscillator,
// byte-beat-processor) and effect-style ones (has input, e.g. crush,
// ladder) under one API. react-native-audio-api splits these into
// WorkletProcessingNode (effect-style, used here) and WorkletSourceNode
// (source-style, extends AudioScheduledSourceNode with explicit
// .start()/.stop() — a real AudioWorkletNode source needs no such call).
// This shim only covers the effect-style case; the 4 source-style
// processors among the still-unported 12 will need a second shim class or a
// reconciled design, not solved here.

import { WorkletProcessingNode, type BaseAudioContext } from 'react-native-audio-api';
import { makeMutable, type SharedValue } from 'react-native-reanimated';
import type { ParamValues, WorkletProcessorModule } from './types';
import { crushProcessor } from './processors/crushProcessor';
import { ladderProcessor } from './processors/ladderProcessor';

// The registry is intentionally heterogeneous (each module's State type
// differs and is only known where it's registered); `any` here is the
// type-erasure boundary, not a leak into calling code.
const registry = new Map<string, WorkletProcessorModule<any>>([
  ['crush-processor', crushProcessor],
  ['ladder-processor', ladderProcessor],
]);

// For processors not yet ported (or app-specific ones) to add themselves
// without editing this file.
export function registerWorkletProcessor<State>(name: string, module: WorkletProcessorModule<State>): void {
  registry.set(name, module);
}

interface AudioWorkletNodeOptions {
  processorOptions?: Record<string, unknown>;
}

// Matches the shape superdough's `node.parameters.get(key).value = value`
// needs, but — unlike a real (per-hap-fixed) AudioParam as superdough
// currently uses it — this stays live: writing `.value` after construction
// updates the next render block, not just the initial one. A strict
// superset of what superdough does today (params set once), not a
// regression. See CLAUDE.md's live-modulation section for why this needs a
// SharedValue (a JSI HostObject, crosses into the worklet runtime by
// reference) rather than a plain captured number (deep-copied once, dead on
// arrival for live updates).
class LiveAudioParam {
  constructor(private readonly shared: SharedValue<number>) {}

  get value(): number {
    return this.shared.value;
  }

  set value(next: number) {
    this.shared.value = next;
  }
}

export class AudioWorkletNode extends WorkletProcessingNode {
  readonly parameters: Map<string, LiveAudioParam>;

  constructor(context: BaseAudioContext, processorName: string, _options?: AudioWorkletNodeOptions) {
    const module = registry.get(processorName);
    if (!module) {
      throw new Error(`No worklet processor registered for "${processorName}"`);
    }

    // Plain object + array, not a Map — captured into the worklet closure
    // below, and Map isn't a type this codebase has confirmed survives the
    // worklet closure-capture boundary. SharedValues (HostObjects) are
    // confirmed to cross by reference; keep everything around them as
    // plain data to avoid introducing an untested capture type.
    const sharedParams: Record<string, SharedValue<number>> = {};
    const paramNames: string[] = [];
    for (const descriptor of module.parameterDescriptors) {
      sharedParams[descriptor.name] = makeMutable(descriptor.defaultValue);
      paramNames.push(descriptor.name);
    }

    const state = module.createState();
    const process = module.process;
    const sampleRate = context.sampleRate;

    super(context, 'AudioRuntime', (inputData, outputData, framesToProcess) => {
      'worklet';

      const params: ParamValues = {};
      for (let i = 0; i < paramNames.length; i++) {
        const name = paramNames[i];
        params[name] = sharedParams[name].value;
      }

      try {
        process(state, inputData, outputData, params, framesToProcess, sampleRate);
      } catch {
        // An uncaught exception here crashes the entire app (this runs on
        // the real-time audio thread's unguarded call path — see the
        // DEVICE-VERIFIED FINDING above). Keep going rather than take the
        // whole app down over one bad block.
        //
        // TEMPORARY DIAGNOSTIC (remove once ladder's silence is explained):
        // fill with an obvious buzz instead of silence, so "still throwing
        // every block" (audible buzz) is distinguishable by ear from
        // "process() ran fine but computed genuine zero" (true silence) —
        // no Metro/console access in a release build to tell otherwise.
        for (let ch = 0; ch < outputData.length; ch++) {
          const out = outputData[ch];
          for (let n = 0; n < out.length; n++) {
            out[n] = n % 2 === 0 ? 0.5 : -0.5;
          }
        }
      }
    });

    this.parameters = new Map();
    for (const name of paramNames) {
      this.parameters.set(name, new LiveAudioParam(sharedParams[name]));
    }
  }
}
