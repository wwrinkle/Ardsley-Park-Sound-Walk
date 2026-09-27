// JS side of the C++ effect kernels (node_modules/react-native-audio-api patch: dsp/SoundWalkKernels.{h,cpp} +
// WorkletProcessingNode kernel path). A kernel node is an ordinary WorkletProcessingNode whose per-block work is done by a
// named C++ function instead of a JS worklet, so nothing runs in Hermes on the audio thread.
//
// To port another effect: implement it in SoundWalkKernels.cpp (params in the same order as the JS processor's
// parameterDescriptors), add its id to KernelId, then add an entry to KERNELS below. Behaviour must match the JS processor
// (it stays as the reference and the A/B fallback; see setNativeKernelsEnabled and the *-js demo buttons).

import type { BaseAudioContext } from 'react-native-audio-api';
import { coarseProcessor } from './processors/coarseProcessor';
import type { WorkletProcessorModule } from './types';

interface KernelEntry {
  id: number; // must match soundwalk::KernelId in SoundWalkKernels.h
  module: WorkletProcessorModule<any>;
}

const KERNELS: Record<string, KernelEntry> = {
  'coarse-processor': { id: 1, module: coarseProcessor },
};

let nativeKernelsEnabled = true;

export function setNativeKernelsEnabled(enabled: boolean): void {
  nativeKernelsEnabled = enabled;
}

export function isNativeKernelName(processorName: string): boolean {
  return nativeKernelsEnabled && processorName in KERNELS;
}

interface KernelNode {
  setKernel: (id: number) => void;
  setKernelParam: (index: number, value: number) => void;
}

interface KernelParam {
  value: number;
  setValueAtTime: (v: number, t?: number) => KernelParam;
  linearRampToValueAtTime: (v: number, t?: number) => KernelParam;
  exponentialRampToValueAtTime: (v: number, t?: number) => KernelParam;
  cancelScheduledValues: (t?: number) => KernelParam;
}

// Returns an object shaped like the worklet AudioWorkletNode shim's result: a real AudioNode with a `parameters` map.
// Parameter automation is applied immediately (superdough sets these once per note).
export function createNativeKernelNode(context: BaseAudioContext, processorName: string): unknown {
  const { id, module } = KERNELS[processorName];
  const node = (
    context as unknown as { createWorkletProcessingNode: (cb: () => void, runtime: string) => KernelNode }
  ).createWorkletProcessingNode(() => {
    'worklet';
  }, 'AudioRuntime');
  node.setKernel(id);

  const values: number[] = [];
  const parameters = new Map<string, KernelParam>();
  module.parameterDescriptors.forEach((descriptor, index) => {
    values[index] = descriptor.defaultValue;
    node.setKernelParam(index, descriptor.defaultValue);
    const set = (v: number): void => {
      values[index] = v;
      node.setKernelParam(index, v);
    };
    const param: KernelParam = {
      get value() {
        return values[index];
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

  return Object.assign(node, { parameters });
}
