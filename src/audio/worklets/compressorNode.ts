// DynamicsCompressorNode-shaped wrapper over compressorProcessor.ts's
// real-time compressor, matching superdough's actual construction pattern
// (helpers.mjs's getCompressor): `new DynamicsCompressorNode(ac, {})` then
// `node.threshold.value = x` / `.ratio.value = x` / etc — real named
// AudioParam-shaped properties, not the generic `.parameters` Map
// webAudioShim.ts's AudioWorkletNode uses (DynamicsCompressorNode is a
// standard Web Audio node, not something constructed via getWorklet()).
//
// Always effect-style (has input), so — unlike webAudioShim.ts's
// AudioWorkletNode, which has to support both source and effect processors
// — this can just subclass WorkletProcessingNode directly, no constructor-
// returns-different-object trick needed.

import { WorkletProcessingNode, type BaseAudioContext } from 'react-native-audio-api';
import { createSynchronizable, type Synchronizable } from 'react-native-worklets';
import type { ParamValues } from './types';
import { LiveAudioParam, computeAutomatedValue as computeAutomatedValueImport } from './liveAudioParam';
import { compressorProcessor } from './processors/compressorProcessor';

export interface DynamicsCompressorOptions {
  threshold?: number;
  knee?: number;
  ratio?: number;
  attack?: number;
  release?: number;
}

export class DynamicsCompressorNode extends WorkletProcessingNode {
  readonly threshold: LiveAudioParam;
  readonly knee: LiveAudioParam;
  readonly ratio: LiveAudioParam;
  readonly attack: LiveAudioParam;
  readonly release: LiveAudioParam;

  constructor(context: BaseAudioContext, options?: DynamicsCompressorOptions) {
    const sharedParams: Record<string, Synchronizable<number>> = {};
    const scheduleParams: Record<string, Synchronizable<string>> = {};
    const paramNames: string[] = [];
    for (const descriptor of compressorProcessor.parameterDescriptors) {
      const initial = (options as Record<string, number> | undefined)?.[descriptor.name] ?? descriptor.defaultValue;
      sharedParams[descriptor.name] = createSynchronizable(initial);
      scheduleParams[descriptor.name] = createSynchronizable('[]');
      paramNames.push(descriptor.name);
    }

    const state = compressorProcessor.createState(context.sampleRate, undefined);
    const process = compressorProcessor.process;
    const sampleRate = context.sampleRate;
    const computeAutomatedValue = computeAutomatedValueImport;

    super(context, 'AudioRuntime', (inputData, outputData, framesToProcess, currentTime) => {
      'worklet';

      try {
        const params: ParamValues = {};
        for (let i = 0; i < paramNames.length; i++) {
          const name = paramNames[i];
          params[name] = computeAutomatedValue(scheduleParams[name].getBlocking(), sharedParams[name].getBlocking(), currentTime);
        }
        process(state, inputData, outputData, params, framesToProcess, sampleRate, currentTime);
      } catch {
        for (let ch = 0; ch < outputData.length; ch++) {
          outputData[ch].fill(0);
        }
      }
    });

    this.threshold = new LiveAudioParam(sharedParams.threshold, scheduleParams.threshold);
    this.knee = new LiveAudioParam(sharedParams.knee, scheduleParams.knee);
    this.ratio = new LiveAudioParam(sharedParams.ratio, scheduleParams.ratio);
    this.attack = new LiveAudioParam(sharedParams.attack, scheduleParams.attack);
    this.release = new LiveAudioParam(sharedParams.release, scheduleParams.release);
  }
}
