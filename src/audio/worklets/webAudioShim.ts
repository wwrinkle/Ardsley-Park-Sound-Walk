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
// OPEN QUESTION, not yet device-verified: crushProcessor.ts and
// ladderProcessor.ts define their per-block functions in a separate module
// from where they're installed into the worklet callback below — each is
// marked 'worklet' at its own definition site (the standard pattern for
// shared worklet utilities), but that specific cross-module composition
// hasn't been through the same device test the inline liveCrush.ts spike
// had. Verify via the sideload CI pipeline (see CLAUDE.md) before trusting
// this for the full 12-processor port.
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

const registry = new Map<string, WorkletProcessorModule>([
  ['crush-processor', crushProcessor],
  ['ladder-processor', ladderProcessor],
]);

// For processors not yet ported (or app-specific ones) to add themselves
// without editing this file.
export function registerWorkletProcessor(name: string, module: WorkletProcessorModule): void {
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

    const processBlock = module.createProcessBlock(context.sampleRate);

    super(context, 'AudioRuntime', (inputData, outputData, framesToProcess) => {
      'worklet';

      const params: ParamValues = {};
      for (let i = 0; i < paramNames.length; i++) {
        const name = paramNames[i];
        params[name] = sharedParams[name].value;
      }

      processBlock(inputData, outputData, params, framesToProcess);
    });

    this.parameters = new Map();
    for (const name of paramNames) {
      this.parameters.set(name, new LiveAudioParam(sharedParams[name]));
    }
  }
}
