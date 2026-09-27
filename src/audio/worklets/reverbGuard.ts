// react-native-audio-api's ConvolverNode dereferences null internal buffers
// if it is processed before an impulse response has been assigned
// (SIGSEGV in ConvolverNode::performConvolution on the render thread, seen on
// both Android and iOS as soon as a pattern with .room() starts).
// superdough's createReverb() builds the convolver, connects it into the
// orbit output straight away, and only later assigns `buffer` (asynchronously
// when generating the IR). A node with no output edge is never pulled by the
// render graph, so this wraps createReverb to hold back the convolver's
// output connection(s) until its buffer is actually set.
//
// Not covered: regenerating the IR on a live node (a later `buffer` set while
// the node is being rendered) still races inside the library (upstream PR
// #1309 territory); leave .room() params constant per pattern for now.

import type { BaseAudioContext } from 'react-native-audio-api';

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

export function installReverbGuard(): void {
  const proto = (globalThis as unknown as { BaseAudioContext: { prototype: Record<string, unknown> } })
    .BaseAudioContext.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
  const original = proto.createReverb;
  if (typeof original !== 'function') return;

  proto.createReverb = function (this: BaseAudioContext, ...args: unknown[]) {
    const convolver = original.apply(this, args) as {
      connect: (...a: unknown[]) => unknown;
      buffer: unknown;
    };
    const bufferAccessor = findAccessor(convolver, 'buffer');
    if (!bufferAccessor?.get || !bufferAccessor.set) return convolver;

    const getBuffer = bufferAccessor.get;
    const setBuffer = bufferAccessor.set;
    const realConnect = convolver.connect.bind(convolver);
    let ready = getBuffer.call(convolver) != null;
    let pending: ConnectArgs[] = [];

    convolver.connect = (...a: unknown[]) => {
      if (ready) return realConnect(...a);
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
          const toConnect = pending;
          pending = [];
          toConnect.forEach((a) => realConnect(...a));
        }
      },
    });

    return convolver;
  };
}
