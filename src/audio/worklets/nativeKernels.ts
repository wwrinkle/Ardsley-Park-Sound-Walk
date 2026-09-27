// JS side of the C++ effect kernels (node_modules/react-native-audio-api patch: dsp/SoundWalkKernels.{h,cpp} +
// WorkletProcessingNode kernel path). A kernel node is an ordinary WorkletProcessingNode whose per-block work is done by a
// named C++ function instead of a JS worklet, so nothing runs in Hermes on the audio thread.
//
// To port another effect: implement it in SoundWalkKernels.cpp (params in the same order as the JS processor's
// parameterDescriptors), add its id to KernelId, then add an entry to KERNELS below. Behaviour must match the JS processor
// (it stays as the reference and the A/B fallback; see setNativeKernelsEnabled and the *-js demo buttons).

import type { BaseAudioContext } from 'react-native-audio-api';
import { coarseProcessor } from './processors/coarseProcessor';
import { compressorProcessor } from './processors/compressorProcessor';
import { djfProcessor } from './processors/djfProcessor';
import { envelopeProcessor } from './processors/envelopeProcessor';
import { fdnReverbProcessor } from './processors/fdnReverbProcessor';
import { feedbackDelayProcessor } from './processors/feedbackDelayProcessor';
import { ladderProcessor } from './processors/ladderProcessor';
import { lfoProcessor } from './processors/lfoProcessor';
import { pulseOscillatorProcessor } from './processors/pulseOscillatorProcessor';
import { supersawOscillatorProcessor } from './processors/supersawOscillatorProcessor';
import { transientProcessor } from './processors/transientProcessor';
import type { WorkletProcessorModule } from './types';

export interface KernelEntry {
  id: number; // must match soundwalk::KernelId in SoundWalkKernels.h
  kind: 'effect' | 'source';
  module: WorkletProcessorModule<any>;
  // Params appended after the descriptor params (must match the layout documented per kernel in SoundWalkKernels.cpp).
  extraParams?: (options: Record<string, unknown> | undefined) => number[];
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);

// Keyed by the superdough worklet name, except 'compressor' and 'feedback-delay' which are dedicated node classes
// (compressorNode.ts / feedbackDelay.ts) rather than getWorklet() names, and 'fdn-reverb' (reverbGuard.ts's
// algorithmic .room(), no superdough counterpart).
export const KERNELS: Record<string, KernelEntry> = {
  'coarse-processor': { id: 1, kind: 'effect', module: coarseProcessor },
  'transient-processor': {
    id: 2,
    kind: 'effect',
    module: transientProcessor,
    extraParams: (o) => [
      num(o?.attackTime, 0.003),
      num(o?.sustainTime, 0.08),
      num(o?.attack, 0),
      num(o?.sustain, 0),
      num(o?.sensitivity, 0.1),
      num(o?.mix, 1),
      num(o?.begin, 0),
      num(o?.end, 0),
    ],
  },
  'djf-processor': { id: 3, kind: 'effect', module: djfProcessor },
  'ladder-processor': { id: 4, kind: 'effect', module: ladderProcessor },
  'feedback-delay': {
    id: 5,
    kind: 'effect',
    module: feedbackDelayProcessor,
    extraParams: (o) => [num(o?.maxDelayTime, 2)],
  },
  compressor: { id: 6, kind: 'effect', module: compressorProcessor },
  'lfo-processor': { id: 7, kind: 'source', module: lfoProcessor },
  'envelope-processor': { id: 8, kind: 'source', module: envelopeProcessor },
  'pulse-oscillator': { id: 9, kind: 'source', module: pulseOscillatorProcessor },
  'supersaw-oscillator': { id: 10, kind: 'source', module: supersawOscillatorProcessor, extraParams: () => [0] },
  'fdn-reverb': { id: 11, kind: 'effect', module: fdnReverbProcessor },
};

// Flat float params for the C++ kernel: descriptor defaults, overridden by `values`, then the entry's extra params.
export function buildKernelParams(
  entry: KernelEntry,
  values?: Record<string, number>,
  options?: Record<string, unknown>
): number[] {
  const params = entry.module.parameterDescriptors.map((d) => values?.[d.name] ?? d.defaultValue);
  return params.concat(entry.extraParams ? entry.extraParams(options) : []);
}

let nativeKernelsEnabled = true;

export function setNativeKernelsEnabled(enabled: boolean): void {
  nativeKernelsEnabled = enabled;
}

export function areNativeKernelsEnabled(): boolean {
  return nativeKernelsEnabled;
}

export function isNativeKernelName(processorName: string): boolean {
  return nativeKernelsEnabled && processorName in KERNELS;
}

interface KernelNodeApi {
  setKernel: (id: number) => void;
  setKernelParam: (index: number, value: number) => void;
  start?: (when?: number) => void;
}

export interface KernelParam {
  value: number;
  setValueAtTime: (v: number, t?: number) => KernelParam;
  linearRampToValueAtTime: (v: number, t?: number) => KernelParam;
  exponentialRampToValueAtTime: (v: number, t?: number) => KernelParam;
  cancelScheduledValues: (t?: number) => KernelParam;
}

// Selects the kernel on an existing library node and returns a `parameters` map. Parameter automation calls are applied
// immediately (superdough sets these once per note; scheduled changes take effect at the next call, not at their time).
export function attachKernel(
  node: KernelNodeApi,
  entryName: string,
  values?: Record<string, number>,
  options?: Record<string, unknown>
): { parameters: Map<string, KernelParam>; setExtraParam: (extraIndex: number, value: number) => void } {
  const entry = KERNELS[entryName];
  const initial = buildKernelParams(entry, values, options);
  node.setKernel(entry.id);
  initial.forEach((value, index) => node.setKernelParam(index, value));

  const descriptors = entry.module.parameterDescriptors;
  const current = initial.slice();
  const parameters = new Map<string, KernelParam>();
  descriptors.forEach((descriptor, index) => {
    const set = (v: number): void => {
      current[index] = v;
      node.setKernelParam(index, v);
    };
    const param: KernelParam = {
      get value() {
        return current[index];
      },
      set value(v: number) {
        set(v);
      },
      setValueAtTime(v) {
        set(v);
        return param;
      },
      linearRampToValueAtTime(v) {
        set(v);
        return param;
      },
      exponentialRampToValueAtTime(v) {
        set(v);
        return param;
      },
      cancelScheduledValues() {
        return param;
      },
    };
    parameters.set(descriptor.name, param);
  });

  return {
    parameters,
    setExtraParam: (extraIndex, value) => node.setKernelParam(descriptors.length + extraIndex, value),
  };
}

export const noopWorklet = (): void => {
  'worklet';
};

// Returns an object shaped like the worklet AudioWorkletNode shim's result: a real AudioNode with a `parameters` map (and
// a `port` for the supersaw "initialize" reset message). Effect kernels run on a WorkletProcessingNode, source kernels
// on a WorkletSourceNode (auto-started, like the JS shim does).
export function createNativeKernelNode(
  context: BaseAudioContext,
  processorName: string,
  options?: Record<string, unknown>
): unknown {
  const entry = KERNELS[processorName];
  const ctx = context as unknown as {
    createWorkletProcessingNode: (cb: () => void, runtime: string) => KernelNodeApi;
    createWorkletSourceNode: (cb: () => void, runtime: string) => KernelNodeApi;
  };
  const node =
    entry.kind === 'source'
      ? ctx.createWorkletSourceNode(noopWorklet, 'AudioRuntime')
      : ctx.createWorkletProcessingNode(noopWorklet, 'AudioRuntime');
  const { parameters, setExtraParam } = attachKernel(node, processorName, undefined, options);

  const extras: Record<string, unknown> = {};
  if (processorName === 'supersaw-oscillator') {
    let token = 0;
    extras.port = {
      onmessage: null,
      postMessage: (data: { type?: string } | null) => {
        if (data && data.type === 'initialize') {
          token += 1;
          setExtraParam(0, token);
        }
      },
    };
  }
  if (entry.kind === 'source') node.start?.();
  return Object.assign(node, { parameters }, extras);
}
