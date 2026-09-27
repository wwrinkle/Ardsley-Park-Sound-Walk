// The AudioWorkletNode-shaped shim matching superdough's getWorklet() call
// contract (helpers.mjs): `new AudioWorkletNode(ac, processorName, config)`,
// then `node.parameters.get(key).value = value` for each param. Backed by
// react-native-audio-api's real-time WorkletProcessingNode/WorkletSourceNode
// — see CLAUDE.md's "chosen architecture" section for why this replaces the
// earlier pre-render + OfflineAudioContext plan, and its "real-time
// worklets" section for a hard-won crash lesson: `process()` must be fully
// self-contained (no references to sibling module-level bindings from
// inside it) or it silently throws on the real-time audio thread.
//
// Not yet wired up as a global: superdough's own unmodified source would
// need `globalThis.AudioWorkletNode = AudioWorkletNode` and a stubbed
// `context.audioWorklet.addModule()` before it runs (see installWebAudioShim
// below, which does exactly that — not yet called anywhere, since actual
// Strudel/superdough integration is still out of scope for this pass, see
// CLAUDE.md Status). This class is usable directly by app code in the
// meantime, the same way the original liveCrush.ts spike was (removed; see git history).
//
// SOURCE vs EFFECT: real Web Audio's AudioWorkletNode unifies source-style
// processors (no input, e.g. lfo, envelope, oscillators) and effect-style
// ones (has input, e.g. crush, ladder) under one API — a source-style node
// needs no explicit start, it just runs once connected. react-native-
// audio-api splits these into WorkletProcessingNode (effect) and
// WorkletSourceNode (source, extends AudioScheduledSourceNode, needs an
// explicit .start()). This constructor picks the right one per the
// registered module's `kind` and calls .start() automatically for source
// nodes, so callers (and eventually superdough) never see that difference.
// The constructor returns that real underlying node (not `this`) — a legal
// JS pattern (a class constructor that returns an object overrides the
// default `this`) — so `.connect()` etc. are the library's own native
// implementation, not proxied. That means the returned value isn't
// literally `instanceof AudioWorkletNode` via the normal prototype chain;
// `static [Symbol.hasInstance]` below fixes that by tracking constructed
// instances directly, which matters for superdough's own `node instanceof
// AudioWorkletNode` check (helpers.mjs).

import { createNativeKernelNode, isNativeKernelName } from './nativeKernels';
import { createNativeShaper, isNativeShaperName } from './nativeShapers';
import {
  BiquadFilterNode,
  DelayNode,
  GainNode,
  StereoPannerNode,
  WaveShaperNode,
  type AudioNode,
  type BaseAudioContext,
} from 'react-native-audio-api';
import { createSynchronizable, type Synchronizable } from 'react-native-worklets';
import type { ParamValues, WorkletProcessorModule } from './types';
import {
  LiveAudioParam,
  ParamVersion,
  readCachedParams as readCachedParamsImport,
  computeAutomatedValue as computeAutomatedValueImport,
  type ParamCache,
} from './liveAudioParam';
import { crushProcessor } from './processors/crushProcessor';
import { ladderProcessor } from './processors/ladderProcessor';
import { coarseProcessor } from './processors/coarseProcessor';
import { shapeProcessor } from './processors/shapeProcessor';
import { distortProcessor } from './processors/distortProcessor';
import { lfoProcessor } from './processors/lfoProcessor';
import { envelopeProcessor } from './processors/envelopeProcessor';
import { transientProcessor } from './processors/transientProcessor';
import { pulseOscillatorProcessor } from './processors/pulseOscillatorProcessor';
import { supersawOscillatorProcessor } from './processors/supersawOscillatorProcessor';
import { djfProcessor } from './processors/djfProcessor';

// The registry is intentionally heterogeneous (each module's State type
// differs and is only known where it's registered); `any` here is the
// type-erasure boundary, not a leak into calling code.
const registry = new Map<string, WorkletProcessorModule<any>>([
  ['crush-processor', crushProcessor],
  ['ladder-processor', ladderProcessor],
  ['coarse-processor', coarseProcessor],
  ['shape-processor', shapeProcessor],
  ['distort-processor', distortProcessor],
  ['lfo-processor', lfoProcessor],
  ['envelope-processor', envelopeProcessor],
  ['transient-processor', transientProcessor],
  ['pulse-oscillator', pulseOscillatorProcessor],
  ['supersaw-oscillator', supersawOscillatorProcessor],
  ['djf-processor', djfProcessor],
]);

// For processors not yet ported (or app-specific ones) to add themselves
// without editing this file.
export function registerWorkletProcessor<State>(name: string, module: WorkletProcessorModule<State>): void {
  registry.set(name, module);
}

export interface AudioWorkletNodeOptions {
  processorOptions?: Record<string, unknown>;
}

// Matches the JS-thread-facing shape of superdough's `node.port.postMessage`
// usage (e.g. supersaw-oscillator's pooled-node reset). Transport is a
// SharedValue-backed mailbox: postMessage JSON-stringifies the payload into
// one SharedValue and bumps a generation counter in another; the worklet
// side (webAudioShim's own wrapper, see below) checks the counter each
// block and calls the module's onMessage when it changes. Only the JS ->
// worklet direction is implemented — nothing in scope for this pass needs
// the reverse (worklet -> JS), so `onmessage` is a inert placeholder, not a
// real delivery path.
class WorkletPort {
  onmessage: ((event: { data: unknown }) => void) | null = null;

  constructor(
    private readonly outbox: Synchronizable<string>,
    private readonly generation: Synchronizable<number>
  ) {}

  postMessage(data: unknown): void {
    this.outbox.setBlocking(JSON.stringify(data));
    this.generation.setBlocking(this.generation.getBlocking() + 1);
  }
}

const constructedNodes = new WeakSet<object>();



// Declaration merging: the constructor below returns a real AudioNode
// subclass instance, not `this` (see the file header comment on why), so
// TypeScript's normal inference from the class body alone wouldn't know
// `.connect()` etc. exist on it. This interface + the class of the same
// name merge into one type that includes both.
export interface AudioWorkletNode extends AudioNode {
  readonly parameters: Map<string, LiveAudioParam>;
  readonly port: WorkletPort;
}

export class AudioWorkletNode {
  static [Symbol.hasInstance](instance: unknown): boolean {
    return typeof instance === 'object' && instance !== null && constructedNodes.has(instance);
  }

  constructor(context: BaseAudioContext, processorName: string, options?: AudioWorkletNodeOptions) {
    if (isNativeKernelName(processorName)) {
      return createNativeKernelNode(context, processorName, options?.processorOptions) as unknown as AudioWorkletNode;
    }
    if (isNativeShaperName(processorName)) {
      return createNativeShaper(context, processorName, options?.processorOptions) as unknown as AudioWorkletNode;
    }
    const module = registry.get(processorName);
    if (!module) {
      throw new Error(`No worklet processor registered for "${processorName}"`);
    }

    // Plain object + array, not a Map — captured into the worklet closure
    // below, and Map isn't a type this codebase has confirmed survives the
    // worklet closure-capture boundary. SharedValues (HostObjects) are
    // confirmed to cross by reference; keep everything around them as
    // plain data to avoid introducing an untested capture type.
    const sharedParams: Record<string, Synchronizable<number>> = {};
    const scheduleParams: Record<string, Synchronizable<string>> = {};
    const paramNames: string[] = [];
    for (const descriptor of module.parameterDescriptors) {
      sharedParams[descriptor.name] = createSynchronizable(descriptor.defaultValue);
      scheduleParams[descriptor.name] = createSynchronizable('[]');
      paramNames.push(descriptor.name);
    }

    const state = module.createState(context.sampleRate, options?.processorOptions);
    const process = module.process;
    const onMessage = module.onMessage;
    const sampleRate = context.sampleRate;
    const portOutbox = createSynchronizable('');
    const portGeneration = createSynchronizable(0);
    // Local re-binding, not a reference to the module-level export name —
    // see liveAudioParam.ts's header and CLAUDE.md's crash section for why
    // this specific indirection is required for a worklet-tagged callback
    // to safely call it.
    const computeAutomatedValue = computeAutomatedValueImport;
    const readCachedParams = readCachedParamsImport;
    const versionSync = createSynchronizable(0);
    const paramVersion = new ParamVersion(versionSync);
    const paramCache: ParamCache = { v: -1, base: {}, sched: {} };
    // Ordinary worklet-local buffers: reading/writing the library's own per-block typed arrays from JS is
    // 1.5-3x slower than plain local Float32Arrays (measured on-device), so copy in/out around process().
    const localIn = [new Float32Array(128), new Float32Array(128)];
    const localOut = [new Float32Array(128), new Float32Array(128)];

    let node: AudioNode;

    if (module.kind === 'source') {
      const sourceNode = context.createWorkletSourceNode((audioData, framesToProcess, currentTime) => {
        'worklet';

        // Everything in this callback is inside the try now, not just
        // process() — see the DEVICE-VERIFIED FINDING in CLAUDE.md: an
        // uncaught exception anywhere on this call path crashes the whole
        // app instantly, and that already bit the params-computation loop
        // itself once (computeAutomatedValue needed its own 'worklet'
        // directive — see liveAudioParam.ts). Silence the block and keep
        // going rather than risk the app over any single bad line here.
        try {
          const params: ParamValues = readCachedParams(
            versionSync,
            paramCache,
            paramNames,
            sharedParams,
            scheduleParams,
            currentTime,
            computeAutomatedValue
          );

          if (onMessage) {
            const generation = portGeneration.getBlocking();
            if (generation !== 0) {
              onMessage(state, JSON.parse(portOutbox.getBlocking()));
              portGeneration.setBlocking(0);
            }
          }
          if (audioData.length === 2 && framesToProcess === 128) {
            process(state, [], localOut, params, framesToProcess, sampleRate, currentTime);
            audioData[0].set(localOut[0]);
            audioData[1].set(localOut[1]);
          } else {
            process(state, [], audioData, params, framesToProcess, sampleRate, currentTime);
          }
        } catch {
          for (let ch = 0; ch < audioData.length; ch++) {
            audioData[ch].fill(0);
          }
        }
      }, 'AudioRuntime');
      sourceNode.start();
      node = sourceNode;
    } else {
      node = context.createWorkletProcessingNode((inputData, outputData, framesToProcess, currentTime) => {
        'worklet';

        try {
          const params: ParamValues = readCachedParams(
            versionSync,
            paramCache,
            paramNames,
            sharedParams,
            scheduleParams,
            currentTime,
            computeAutomatedValue
          );

          if (onMessage) {
            const generation = portGeneration.getBlocking();
            if (generation !== 0) {
              onMessage(state, JSON.parse(portOutbox.getBlocking()));
              portGeneration.setBlocking(0);
            }
          }
          if (inputData.length === 2 && outputData.length === 2 && framesToProcess === 128) {
            localIn[0].set(inputData[0]);
            localIn[1].set(inputData[1]);
            process(state, localIn, localOut, params, framesToProcess, sampleRate, currentTime);
            outputData[0].set(localOut[0]);
            outputData[1].set(localOut[1]);
          } else {
            process(state, inputData, outputData, params, framesToProcess, sampleRate, currentTime);
          }
        } catch {
          for (let ch = 0; ch < outputData.length; ch++) {
            outputData[ch].fill(0);
          }
        }
      }, 'AudioRuntime');
    }

    const parameters = new Map<string, LiveAudioParam>();
    for (const name of paramNames) {
      parameters.set(name, new LiveAudioParam(sharedParams[name], scheduleParams[name], paramVersion));
    }

    const port = new WorkletPort(portOutbox, portGeneration);

    Object.assign(node, { parameters, port });
    constructedNodes.add(node);

    // Deliberate: see the file header comment on why this constructor
    // returns the real underlying node instead of `this`.
    return node as unknown as AudioWorkletNode;
  }
}

// Wires superdough's own unmodified source up to this shim: assigns the
// global AudioWorkletNode constructor superdough's `new AudioWorkletNode(...)`
// call sites resolve, and stubs `context.audioWorklet.addModule()` (a no-op
// — our processors are pre-registered TS modules, not loaded from a URL).
// Not called anywhere yet — Strudel/superdough integration is still out of
// scope for this pass (see CLAUDE.md Status). Safe to call once that starts.
export function installWebAudioShim(context: BaseAudioContext): void {
  (globalThis as Record<string, unknown>).AudioWorkletNode = AudioWorkletNode;
  // Every node superdough builds via the context's factory methods must be
  // explicit-stereo: react-native-audio-api nodes otherwise process IN PLACE
  // on their input's buffer, so fan-out (vowel's 5 parallel filters, the
  // send taps) corrupts the shared source buffer for later consumers. See
  // rnGlobalPolyfills.ts's ExplicitStereoGainNode for the full finding.
  const explicit = { channelCount: 2, channelCountMode: 'explicit' } as const;
  Object.assign(context, {
    audioWorklet: {
      addModule: async () => {},
    },
    createGain: () => new GainNode(context, explicit),
    createBiquadFilter: () => new BiquadFilterNode(context, explicit),
    createStereoPanner: () => new StereoPannerNode(context, explicit),
    createWaveShaper: () => new WaveShaperNode(context, explicit),
    createDelay: (maxDelayTime?: number) =>
      new DelayNode(context, maxDelayTime === undefined ? explicit : { ...explicit, maxDelayTime }),
  });
}
