// Must be the FIRST import in any file that (transitively) imports
// @strudel/core, @strudel/webaudio, or superdough — side-effect-only,
// deliberately has no other imports of its own, so it's guaranteed to run
// before any of those packages' top-level code does. ES module imports
// fully evaluate (including everything they themselves import) before the
// importing module's own top-level statements run — so a polyfill written
// AFTER an `import '@strudel/core'` line in the SAME file is already too
// late; putting it in its own leaf module and importing that module FIRST
// is the only reliable way to guarantee ordering. This was found the hard
// way: an earlier version had these polyfills inline in strudelSetup.ts,
// positioned after the @strudel/core import, and it crashed the whole app
// at startup with `ReferenceError: Property 'document' doesn't exist` —
// see CLAUDE.md's "Real Strudel integration" section for the full story.
//
// `globalThis.window` already resolves truthy in this RN environment (from
// some other package in the dependency graph, not this file — confirmed by
// the fact the crash happened even though this polyfill hadn't run yet).
// That's what let @strudel/core/signal.mjs's `if (typeof window !==
// 'undefined')` top-level guard pass and reach a bare `document.
// addEventListener(...)` call, which then threw since nothing provides
// `document` at all. So `window` below is likely redundant, but kept as
// insurance (idempotent, harmless) — `document` and `OfflineAudioContext`
// are the ones confirmed necessary.

import {
  OfflineAudioContext,
  GainNode,
  ConstantSourceNode,
  StereoPannerNode,
  WaveShaperNode,
} from 'react-native-audio-api';
import { ChannelMergerNode, ChannelSplitterNode } from './worklets/channelRoutingNodes';
import { DynamicsCompressorNode } from './worklets/compressorNode';

// Small helper — by this point in the file there are enough of these
// "polyfill a bare global Web Audio constructor" cases (found one crash at
// a time, then swept proactively once the pattern became obvious: superdough
// assumes every node type is a real browser global, e.g. `new GainNode(...)`
// with no import at all, exactly like `window.GainNode` in a real browser)
// that a shared helper is clearer than repeating the same three lines.
function setGlobalIfMissing(name: string, value: unknown): void {
  if (typeof (globalThis as Record<string, unknown>)[name] === 'undefined') {
    (globalThis as Record<string, unknown>)[name] = value;
  }
}

// `window === globalThis` here, matching real browsers exactly (where that
// equality genuinely holds) — so anything added below as a "window" method
// is added directly to globalThis, not to some separate stub object. This
// also means a bare, unqualified `addEventListener(...)` call anywhere
// else in the app would now resolve to this same no-op too; harmless in
// practice (nothing else here calls it), but worth knowing if it's ever
// surprising in a debugger.
if (typeof (globalThis as { window?: unknown }).window === 'undefined') {
  (globalThis as unknown as { window: unknown }).window = globalThis;
}

// superdough/dspworklet.mjs (re-exported through superdough's own barrel,
// so evaluated on ANY `import ... from 'superdough'`, whether or not this
// specific file's exports are used) has a top-level `if (typeof window !==
// 'undefined') { window.addEventListener('message', ...) }` — for the
// dough() live-coding feature we're not using, but its mere presence at
// module scope means this runs regardless. `addEventListener` isn't a real
// RN/Hermes global. Found by reading the source, not from a second crash.
const globalWithEvents = globalThis as unknown as {
  addEventListener?: unknown;
  removeEventListener?: unknown;
  postMessage?: unknown;
};
if (typeof globalWithEvents.addEventListener === 'undefined') {
  const noop = (): void => {};
  globalWithEvents.addEventListener = noop;
  globalWithEvents.removeEventListener = noop;
  globalWithEvents.postMessage = noop;
}

setGlobalIfMissing('OfflineAudioContext', OfflineAudioContext);

// superdough/superdoughoutput.mjs's SuperdoughOutput class — the default
// output routing used for EVERY sound, not an optional feature — builds a
// `new ChannelMergerNode(...)` in its constructor and a
// `new ChannelSplitterNode(...)` per voice. react-native-audio-api has
// neither at all (not a polyfill-ordering issue this time — genuinely
// missing from the library). See channelRoutingNodes.ts for what these
// shims actually do and don't support (narrow: default stereo routing
// only, no true multi-channel "orbit" support).
setGlobalIfMissing('ChannelMergerNode', ChannelMergerNode);
setGlobalIfMissing('ChannelSplitterNode', ChannelSplitterNode);

// DEVICE-VERIFIED (2026-09-24): past ChannelMergerNode, the next error was
// `Property 'GainNode' doesn't exist` — same underlying pattern. A
// proactive sweep of every reachable superdough file for bare
// `new SomeCapitalizedName(...)` calls (not just this one) turned up the
// full remaining set in one pass rather than one crash at a time:
// GainNode/ConstantSourceNode/StereoPannerNode/WaveShaperNode are all real
// react-native-audio-api exports, just not globals; DynamicsCompressorNode
// is our own shim (compressorNode.ts — react-native-audio-api has no
// compressor node at all, see CLAUDE.md). `AudioContext` itself is
// deliberately NOT polyfilled here — superdough's own
// getAudioContext()/setAudioContext() (audioContext.mjs) only fall back to
// `new AudioContext()` if nothing was injected first, and strudelSetup.ts
// always calls `setAudioContext(ourContext)` before anything else runs, so
// that fallback path should never actually execute.
setGlobalIfMissing('GainNode', GainNode);
setGlobalIfMissing('ConstantSourceNode', ConstantSourceNode);
setGlobalIfMissing('StereoPannerNode', StereoPannerNode);
setGlobalIfMissing('WaveShaperNode', WaveShaperNode);
setGlobalIfMissing('DynamicsCompressorNode', DynamicsCompressorNode);

// Minimal no-op DOM stub — not a real document, just enough surface area
// to stop code that assumes "window exists => document exists" (true in
// every real environment, not true after the window polyfill above) from
// throwing at module-import time. Every member here was found by actually
// hitting a crash for it (real ones so far: @strudel/core/signal.mjs's
// top-level mousemove listener). Extend this list the same way if a future
// crash log points at another missing document member — don't try to
// guess the full DOM surface up front.
if (typeof (globalThis as { document?: unknown }).document === 'undefined') {
  const noop = (): void => {};
  const documentStub = {
    addEventListener: noop,
    removeEventListener: noop,
    dispatchEvent: noop,
    createElement: () => ({ setAttribute: noop, style: {} }) as unknown,
    getElementById: () => null,
    body: {
      appendChild: noop,
      removeChild: noop,
      clientWidth: 0,
      clientHeight: 0,
    },
  };
  (globalThis as unknown as { document: unknown }).document = documentStub;
}

// TEMPORARY DIAGNOSTIC (2026-09-24): the GainNode/ConstantSourceNode/
// StereoPannerNode/WaveShaperNode/DynamicsCompressorNode polyfill sweep
// above was device-tested and the app still hit
// `Property 'GainNode' doesn't exist` at the exact same [getTrigger] call
// site as before the fix -- despite the fix being confirmed present in the
// built commit and using the identical mechanism that already worked for
// OfflineAudioContext/ChannelMergerNode/ChannelSplitterNode/document in
// this same file.
//
// DEVICE-VERIFIED: calling console.log(...) unconditionally at this file's
// own MODULE-EVAL time (i.e. at app startup, before React mounts) produced
// a full white-screen hang -- process alive (confirmed via `pymobiledevice3
// developer dvt proclist`), zero syslog output at all (not even routine
// UIKitCore noise), no crash report generated. Every other console.log
// used successfully in this project so far ([LADDERENV], [FBDELAY],
// [cyclist] start, [getTrigger] error) fires from INSIDE a button-press
// handler, after RN's bridge/console-forwarding is already up -- never
// this early. Exporting this as a function instead, called from
// strudelSetup.ts's toggleStrudelProofOfLife() on first press, not at
// import time. Remove once the real GainNode cause is found.
export function logPolyfillCheck(): void {
  console.log(
    '[POLYFILLCHECK]',
    JSON.stringify({
      window: typeof (globalThis as Record<string, unknown>).window,
      document: typeof (globalThis as Record<string, unknown>).document,
      OfflineAudioContext: typeof (globalThis as Record<string, unknown>).OfflineAudioContext,
      ChannelMergerNode: typeof (globalThis as Record<string, unknown>).ChannelMergerNode,
      ChannelSplitterNode: typeof (globalThis as Record<string, unknown>).ChannelSplitterNode,
      GainNode: typeof (globalThis as Record<string, unknown>).GainNode,
      ConstantSourceNode: typeof (globalThis as Record<string, unknown>).ConstantSourceNode,
      StereoPannerNode: typeof (globalThis as Record<string, unknown>).StereoPannerNode,
      WaveShaperNode: typeof (globalThis as Record<string, unknown>).WaveShaperNode,
      DynamicsCompressorNode: typeof (globalThis as Record<string, unknown>).DynamicsCompressorNode,
      importedGainNodeType: typeof GainNode,
    }),
  );
}
