// Making superdough's .room() usable on react-native-audio-api's ConvolverNode.
// Three separate problems, all handled by wrapping BaseAudioContext.createReverb:
//
// 1. Crash before the IR exists. ConvolverNode dereferences null internal
//    buffers if it is processed before a buffer is assigned (SIGSEGV in
//    ConvolverNode::performConvolution on the render thread). superdough
//    connects the convolver into the orbit output immediately and assigns
//    `buffer` later, so hold back the convolver's output connection until
//    the buffer is actually set (a node with no output edge is never pulled
//    by the render graph).
// 2. CPU. Uniform partitioned convolution costs ~O(IR length) per render
//    block; superdough's default 2s decay -> 3s IR uses nearly the whole
//    audio-thread budget on a phone (underruns, timing drift). Cap the IR
//    length (MAX_IR_SECONDS); the requested duration is still recorded on
//    the node so superdough's "did the params change?" check doesn't
//    regenerate the IR every hap.
// 3. Level. The convolver's output is much quieter than a browser's for the
//    same settings, so the wet path gets a fixed makeup gain (WET_GAIN).
//
// (The other half of "no reverb at all" was OfflineAudioContext never
// firing `oncomplete`; see rnGlobalPolyfills.ts.)
//
// Not covered: regenerating the IR on a live node (a later `buffer` set while
// the node is being rendered) still races inside the library (upstream PR
// #1309 territory); keep .room() params constant per pattern for now.

import type { BaseAudioContext } from 'react-native-audio-api';

const MAX_IR_SECONDS = 0.6;
const WET_GAIN = 2.5;

type ConnectArgs = [target: unknown, ...rest: unknown[]];

function findAccessor(obj: object, name: string): PropertyDescriptor | undefined {
  let current: object | null = obj;
  while (current) {
    const descriptor = Object.getOwnPropertyDescriptor(current, name);
    if (descriptor) return descriptor;
    current = Object.getPrototypeOf(current);
  }
  return undefined;
}

interface GuardedConvolver {
  connect: (...a: unknown[]) => unknown;
  buffer: unknown;
  duration?: number;
  generate: (d?: number, ...rest: unknown[]) => void;
}

export function installReverbGuard(): void {
  const proto = (globalThis as unknown as { BaseAudioContext: { prototype: Record<string, unknown> } })
    .BaseAudioContext.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
  const original = proto.createReverb;
  if (typeof original !== 'function') return;

  proto.createReverb = function (this: BaseAudioContext, ...args: unknown[]) {
    const ctx = this as unknown as {
      createGain: () => { gain: { value: number }; connect: (...a: unknown[]) => unknown };
    };

    // Cap the very first generation (createReverb calls generate(...) itself).
    const requestedDuration = args[0] as number | undefined;
    args[0] = Math.min(requestedDuration ?? 2, MAX_IR_SECONDS);

    const convolver = original.apply(this, args) as GuardedConvolver;
    convolver.duration = requestedDuration;

    // Later regenerations (pattern changed .room params): cap too, but keep the requested duration on the node.
    const originalGenerate = convolver.generate.bind(convolver);
    convolver.generate = (d?: number, ...rest: unknown[]) => {
      originalGenerate(Math.min(d ?? 2, MAX_IR_SECONDS), ...rest);
      convolver.duration = d;
    };

    const bufferAccessor = findAccessor(convolver, 'buffer');
    if (!bufferAccessor?.get || !bufferAccessor.set) return convolver;

    const getBuffer = bufferAccessor.get;
    const setBuffer = bufferAccessor.set;
    const wet = ctx.createGain();
    wet.gain.value = WET_GAIN;
    const realConnect = convolver.connect.bind(convolver);
    let ready = getBuffer.call(convolver) != null;
    let pending: ConnectArgs[] = [];

    const flush = (): void => {
      realConnect(wet);
      pending.forEach((a) => wet.connect(...a));
      pending = [];
    };
    if (ready) flush();

    convolver.connect = (...a: unknown[]) => {
      if (ready) return wet.connect(...a);
      pending.push(a as ConnectArgs);
      return a[0];
    };

    Object.defineProperty(convolver, 'buffer', {
      configurable: true,
      get: () => getBuffer.call(convolver),
      set: (value: unknown) => {
        setBuffer.call(convolver, value);
        if (!ready && value != null) {
          ready = true;
          flush();
        }
      },
    });

    return convolver;
  };
}
