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
  BaseAudioContext,
  AudioContext,
  AudioNode,
  AudioParam,
  AudioScheduledSourceNode,
  GainNode,
  ConstantSourceNode,
  StereoPannerNode,
  WaveShaperNode,
} from 'react-native-audio-api';
import { ChannelMergerNode, ChannelSplitterNode } from './worklets/channelRoutingNodes';
import { DynamicsCompressorNode } from './worklets/compressorNode';
import { LiveAudioParam } from './worklets/liveAudioParam';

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

// Browser OfflineAudioContext reports completion via `oncomplete` (event.renderedBuffer);
// react-native-audio-api's only returns a Promise from startRendering(). superdough's reverb
// impulse-response generator (reverbGen.mjs) relies on `oncomplete`, so without this the
// IR callback never fires, the convolver never gets a buffer, and .room() is silent.
class CompatOfflineAudioContext extends OfflineAudioContext {
  oncomplete: ((event: { renderedBuffer: unknown }) => void) | null = null;

  async startRendering() {
    const renderedBuffer = await super.startRendering();
    this.oncomplete?.({ renderedBuffer });
    return renderedBuffer;
  }
}
setGlobalIfMissing('OfflineAudioContext', CompatOfflineAudioContext);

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
// compressor node at all, see CLAUDE.md).
// react-native-audio-api's native graph gives a fan-out node's SECOND and
// later consumers an all-zero buffer unless that node is in EXPLICIT
// channel-count mode (GainNode::processNode works in place on its input's
// buffer; the "already processed this quantum" cache returns the node's own,
// never-written buffer). superdough's per-hap output gain feeds both the
// orbit output and the delay/reverb sends, so with the default mode every
// send received silence (no delay echoes). Explicit stereo mode makes the
// node mix into its own buffer, fixing the cache. Applies to every bare
// `new GainNode(...)` in superdough; `createGain()` results are unaffected.
class ExplicitStereoGainNode extends GainNode {
  constructor(context: ConstructorParameters<typeof GainNode>[0], options?: ConstructorParameters<typeof GainNode>[1]) {
    super(context, { channelCount: 2, channelCountMode: 'explicit', ...options });
  }
}
setGlobalIfMissing('GainNode', ExplicitStereoGainNode);
setGlobalIfMissing('ConstantSourceNode', ConstantSourceNode);
class ExplicitStereoPannerNode extends StereoPannerNode {
  constructor(context: ConstructorParameters<typeof StereoPannerNode>[0], options?: ConstructorParameters<typeof StereoPannerNode>[1]) {
    super(context, { channelCount: 2, channelCountMode: 'explicit', ...options });
  }
}
setGlobalIfMissing('StereoPannerNode', ExplicitStereoPannerNode);
class ExplicitWaveShaperNode extends WaveShaperNode {
  constructor(context: ConstructorParameters<typeof WaveShaperNode>[0], options?: ConstructorParameters<typeof WaveShaperNode>[1]) {
    super(context, { channelCount: 2, channelCountMode: 'explicit', ...options });
  }
}
setGlobalIfMissing('WaveShaperNode', ExplicitWaveShaperNode);
setGlobalIfMissing('DynamicsCompressorNode', DynamicsCompressorNode);

// DEVICE-VERIFIED (2026-09-24), found via a real syslog capture at the
// exact right moment (earlier attempts kept missing it -- the crash below
// happens within milliseconds of process start, at MODULE IMPORT time, not
// from a button press, so a syslog tail started even slightly late showed
// nothing at all -- easy to mistake for a genuine hang, which is what
// happened for a while before this capture landed): once GainNode above is
// polyfilled, superdough/vowel.mjs's top-level `if (typeof GainNode !==
// 'undefined') { ...; BaseAudioContext.prototype.createVowelFilter = ...
// }` guard now passes, and its body references bare `BaseAudioContext`
// with no guard of its own -- `ReferenceError: Property 'BaseAudioContext'
// doesn't exist`, thrown during `[runtime not ready]` before React ever
// mounts, hence the blank white screen with zero console output (nothing
// after this point in the bundle's top-level evaluation ever runs,
// including App.tsx's own component definition). Confirmed a real,
// exported runtime class (not just a TS type) from react-native-audio-api
// -- `export { default as BaseAudioContext } from './core/BaseAudioContext'`
// in api.ts -- so it polyfills the same way as everything else here.
// reverb.mjs and feedbackdelay.mjs reference the same bare
// `BaseAudioContext` inside their own `AudioContext`/`DelayNode` guards;
// this fixes all three regardless of whether those specific guards ever
// pass.
setGlobalIfMissing('BaseAudioContext', BaseAudioContext);

// DEVICE-CONFIRMED-WORKING SESSION FOUND THIS GAP (2026-09-24), NOT YET
// DEVICE-TESTED: `superdough/reverb.mjs` gates its ENTIRE effect (both
// `adjustLength` and `createReverb`, i.e. all of `.room()`) behind
// `if (typeof AudioContext !== 'undefined')` — a plain feature-detection
// guard, unrelated to the two lazy fallback-constructors below. An earlier
// version of this file deliberately left `AudioContext` unpolyfilled,
// reasoning that those fallbacks (superdough's own `getAudioContext()`,
// and `reverbGen.generateReverb()`'s own `e.audioContext || new
// AudioContext()`) should never fire since strudelSetup.ts always injects
// our real context first — true, but that reasoning was about a DIFFERENT
// code path than this one, and had the unintended side effect of silently
// disabling reverb entirely (no error at all, the whole block just never
// runs). Swept the full reachable bundle
// (`grep -noE '\btypeof AudioContext\b|AudioContext\.prototype\.|new
// AudioContext\(' node_modules/superdough/dist/index.mjs`, the actual
// bundle Metro resolves, not the loose source files) and confirmed exactly
// 3 bare `AudioContext` references total: the two fallback-constructors
// (unaffected by this change, since they only fire if nothing was
// injected, which still shouldn't happen) and this one guard — so
// polyfilling it only unlocks reverb, nothing else is gated on it.
setGlobalIfMissing('AudioContext', AudioContext);

// DEVICE-VERIFIED (2026-09-24): `[getTrigger] error: Property 'AudioNode'
// doesn't exist`, surfaced during a sample-pattern trigger that took
// longer to load than its scheduled time (`ac.currentTime > t` —
// sampler.mjs's own "loading sound took too long" cleanup path). Traced
// to `helpers.mjs`'s `releaseAudioNode(node)`, called to discard the
// now-unused buffer source: `if (!(node instanceof AudioNode)) { throw
// ...; }`. A NEW pattern this sweep hadn't checked for before —
// `instanceof SomeCapitalizedName`, distinct from `new X(`/
// `X.prototype.`/`typeof X`. Swept the whole reachable bundle for it
// (`grep -noE 'instanceof [A-Z][a-zA-Z]*'`) and found a second one in the
// exact same function, checked right after this one:
// `AudioScheduledSourceNode` (used to decide whether to call `.stop()`
// during cleanup) — would have thrown next, immediately after fixing
// just `AudioNode` alone, so fixed both in the same pass rather than
// waiting for a second build-test cycle. Both are real exported classes
// from react-native-audio-api (`AudioNode` is the base class every other
// node here already extends; `AudioScheduledSourceNode` is the base for
// oscillator/buffer-source-style nodes) — confirmed via api.ts, not
// guessed.
setGlobalIfMissing('AudioNode', AudioNode);
setGlobalIfMissing('AudioScheduledSourceNode', AudioScheduledSourceNode);

// DEVICE-VERIFIED (2026-09-25), found by reasoning through a reported bug
// rather than a direct crash log this time: after pressing several demo
// buttons in a row (including a filter-based one, e.g. "Cutoff"), the
// Sample Pattern demo's "bd" started sounding thin/hi-hat-like instead of
// like a bass drum — but sounded correct again after a fresh app launch.
// Traced to `nodePools.mjs`'s `getParams(node)`, used by
// `releaseNodeToPool()` (called from `Chain.releaseNodes()` for any
// pooled node — filters/compressor/supersaw all use pooling, see
// helpers.mjs/superdough.mjs/synth.mjs's `getNodeFromPool()` calls):
// `if (value instanceof AudioParam) { params.add(value); }` — another
// bare `instanceof` global, same category as AudioNode/
// AudioScheduledSourceNode above. Since `Chain.releaseNodes()` calls this
// inside a plain `Array.prototype.forEach`, an exception thrown partway
// through (which this would cause, given AudioParam wasn't a global)
// aborts the loop immediately — any node positioned AFTER the failing one
// in that hap's node list never gets disconnected, left dangling and
// still connected to the shared output bus. A leftover filter node stuck
// in the graph would keep coloring every sound that plays afterward,
// including a totally unrelated later sample — plausibly explaining both
// the timbre change (a stuck highpass-ish leftover stripping bass
// frequencies) and why a fresh launch (no leaked nodes yet) fixed it.
// Real exported class from react-native-audio-api, confirmed via api.ts.
setGlobalIfMissing('AudioParam', AudioParam);

// Closes a gap flagged earlier in CLAUDE.md ("LiveAudioParam needed real
// automation methods"): nodePools.mjs's getParams() uses `instanceof
// AudioParam` to find a pooled node's automatable params, so it can call
// cancelScheduledValues() on them before the node is reused —
// LiveAudioParam (our own SharedValue-backed automation shim, used by
// DynamicsCompressorNode's threshold/knee/ratio/attack/release; confirmed
// it's the only pooled node type that actually has LiveAudioParam
// properties — FeedbackDelayNode is a per-orbit singleton, never pooled
// via nodePools.mjs at all) isn't a real subclass of AudioParam, so those
// 5 params were invisible to that check — stale scheduled automation
// could linger audibly on a reused pooled compressor node. Same
// Symbol.hasInstance technique already used for AudioWorkletNode in
// webAudioShim.ts, just applied to an external class we don't own (can't
// add a static method inside AudioParam's own class body — it's not
// ours to edit — so it's patched onto the constructor after import
// instead). Preserves the default instanceof behavior for genuine native
// AudioParam instances (BiquadFilter's frequency/Q, GainNode's gain,
// etc.) via the same prototype-chain check `instanceof` would otherwise
// do on its own, rather than replacing it outright.
Object.defineProperty(AudioParam, Symbol.hasInstance, {
  value: (instance: unknown): boolean =>
    instance instanceof LiveAudioParam ||
    (typeof instance === 'object' && instance !== null && AudioParam.prototype.isPrototypeOf(instance)),
  configurable: true,
});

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

// superdough registers node cleanup via the standard `node.onended = fn`
// (its `onceEnded` helper); react-native-audio-api only exposes the
// camelCase `onEnded`, so the assignment used to be a silent no-op and NO
// node was ever released (every hap leaked its whole effect chain; found
// on Android via a live-node counter, growing per-block cost and eventual
// crash). Alias it, calling back with the node as `this` like the DOM does.
Object.defineProperty(AudioScheduledSourceNode.prototype, 'onended', {
  configurable: true,
  get(this: { __onended?: unknown }) {
    return this.__onended ?? null;
  },
  set(this: { __onended?: ((ev: unknown) => void) | null; onEnded: unknown }, fn: ((ev: unknown) => void) | null) {
    this.__onended = fn;
    this.onEnded = fn ? (ev: unknown) => fn.call(this, ev) : null;
  },
});
