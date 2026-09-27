// PROOF-OF-LIFE: real @strudel/core + @strudel/mini + @strudel/webaudio +
// superdough running against react-native-audio-api via webAudioShim.ts,
// not a rewrite of either. Mirrors web-demo/src/strudelTest.ts's wiring
// (same minimal example from @strudel/webaudio's own README), but React
// Native needs several things the browser gives for free — all found by
// reading superdough's real source directly before writing any of this,
// not guessed at:
//
// 1. `initAudioOnFirstClick()` (what the README recommends) calls
//    `document.addEventListener(...)` — a literal DOM API that doesn't
//    exist in RN at all. Bypassed entirely; call `initAudio()` directly
//    from a real user gesture (a button press) instead, which satisfies
//    the same "needs a user gesture to start audio" requirement.
// 2. `initAudio()` itself has `if (typeof window === 'undefined') return;`
//    — silently skips ALL of its setup (including loading worklets) with
//    no error at all if `window` doesn't exist, which it doesn't in RN by
//    default. Polyfilled defensively below.
// 3. That same function's audio-context-resume logic evaluates
//    `(!audioCtx) instanceof OfflineAudioContext`, which requires
//    `OfflineAudioContext` to be a resolvable global merely to evaluate
//    the expression (regardless of which branch "wins" — it's always
//    false, likely an upstream bug, not ours to fix) — polyfilled below
//    from react-native-audio-api's own export, or this throws a
//    ReferenceError and initAudio()'s promise rejects.
// 4. `getAudioContext()`/`setAudioContext()` (audioContext.mjs) give a
//    clean injection point — call `setAudioContext(ourContext)` before
//    anything else needs one, so superdough never tries to construct its
//    own `new AudioContext()` (which wouldn't be our shimmed context at
//    all).
// 5. Nothing in superdough references AudioWorkletNode/audioWorklet at
//    module-import time (confirmed: registerWorklet() just pushes a URL
//    into an array; the real audioWorklet.addModule() call only happens
//    lazily inside loadWorklets(), itself only reachable from initAudio()
//    below) — so installWebAudioShim() just needs to run before the first
//    real pattern trigger, not before any import resolves.
//
// DEVICE-VERIFIED CRASH FIX: the window/document/OfflineAudioContext
// polyfills used to live inline in this file, after the @strudel/core
// import — too late, since ES imports fully evaluate before the importing
// module's own code runs. Crashed the whole app at startup with
// `ReferenceError: Property 'document' doesn't exist`. Moved to
// rnGlobalPolyfills.ts, a side-effect-only leaf module with no imports of
// its own, imported FIRST below — see that file for the full story.

import './rnGlobalPolyfills';
import { AudioContext } from 'react-native-audio-api';
import { createAudioClock } from './audioClock';
import { installReverbGuard } from './worklets/reverbGuard';
import { setNativeShapersEnabled } from './worklets/nativeShapers';
import { setNativeKernelsEnabled } from './worklets/nativeKernels';
import { startBackgroundPlayback, stopBackgroundPlayback } from './backgroundPlayback';
import { installWebAudioShim } from './worklets/webAudioShim';
import { installFeedbackDelay } from './worklets/feedbackDelay';
import { OPTIMIZATIONS, isOptimizationEnabled } from './optimizations';
import { installCrackleCache } from './crackleCache';
import { repl, note, s as sound, evaluate } from '@strudel/core';
import { miniAllStrings } from '@strudel/mini';
import { webaudioOutput } from '@strudel/webaudio';
import { registerSynthSounds, resetGlobalEffects, setAudioContext, initAudio, samples } from 'superdough';

interface StrudelScheduler {
  setPattern: (pattern: unknown) => void;
  start: () => void;
  stop: () => void;
}

// One shared scheduler/AudioContext for every demo button in this file —
// real Strudel usage is one engine with a switchable pattern, not one
// engine per pattern, and standing up a second AudioContext + a second
// repl() just to demo a second pattern would double the audio engine load
// for no reason. `activeDemo` tracks which demo's pattern is the one
// currently playing (or null if stopped), since `started` alone can't
// distinguish "the synth demo is playing" from "the sample demo is
// playing" once there's more than one.
let scheduler: StrudelScheduler | null = null;
let context: AudioContext | null = null;
let activeDemo: string | null = null;
let sampleBankLoaded = false;

async function ensureSchedulerReady(): Promise<{ scheduler: StrudelScheduler; context: AudioContext }> {
  if (scheduler && context) {
    return { scheduler, context };
  }

  const ctx = new AudioContext();
  context = ctx;

  installWebAudioShim(ctx);
  // Per CLAUDE.md's install-order note: must run after superdough's own
  // modules have evaluated. Already true here — this is the first
  // statement in this module's own body, after every import above has
  // already resolved — so this patch wins over superdough's own broken
  // feedbackdelay.mjs version, not the other way around.
  installFeedbackDelay();
  installReverbGuard();

  setAudioContext(ctx);
  miniAllStrings();
  registerSynthSounds();
  installCrackleCache();

  await initAudio({ disableWorklets: false });

  const audioClock = createAudioClock(ctx);
  sharedAudioClock = audioClock;

  const { scheduler: s } = repl({
    defaultOutput: webaudioOutput,
    getTime: () => ctx.currentTime,
    setInterval: audioClock.setInterval,
    clearInterval: audioClock.clearInterval,
  }) as { scheduler: StrudelScheduler };
  scheduler = s;

  const originalStart = s.start.bind(s);
  const originalStop = s.stop.bind(s);
  s.start = (...args: unknown[]) => {
    // Orbit-level effects (djf, delay, ...) are created once per orbit and keep their last value; without a reset a
    // previous pattern's .djf() keeps filtering every later pattern.
    resetGlobalEffects();
    void startBackgroundPlayback();
    return (originalStart as (...a: unknown[]) => unknown)(...args);
  };
  s.stop = (...args: unknown[]) => {
    void stopBackgroundPlayback();
    return (originalStop as (...a: unknown[]) => unknown)(...args);
  };

  return { scheduler: s, context: ctx };
}

let sharedAudioClock: ReturnType<typeof createAudioClock> | null = null;

// Wait using the audio-driven clock (keeps running with the screen off, unlike RN's setTimeout on Android).
export function audioSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const clock = sharedAudioClock;
    if (!clock) {
      setTimeout(resolve, ms);
      return;
    }
    const start = Date.now();
    const id = clock.setInterval(() => {
      if (Date.now() - start >= ms) {
        clock.clearInterval(id);
        resolve();
      }
    }, 50);
  });
}

interface TimingEntry {
  id: number;
  name: string;
  count: number;
  avgUs: number;
  maxUs: number;
  // Only on entry id 0 (whole render callback), see SoundWalkKernels.h's RenderTiming.
  frames?: number;
  loadPct?: number;
  maxLoadPct?: number;
  overBudget?: number;
}

// Whole audio-thread cost of whatever is playing right now, measured natively around every render callback (plus the
// per-kernel breakdown). Start a demo, flip CPU-saving switches, then run this for each setting and compare.
export async function measureAudioLoad(seconds: number, onLine: (line: string) => void): Promise<void> {
  const emit = (line: string): void => {
    console.log(`[LOAD] ${line}`);
    onLine(line);
  };
  const { context: ctx } = await ensureSchedulerReady();
  const timings = ctx as unknown as { resetKernelTimings(): void; getKernelTimings(): TimingEntry[] };
  const switches = OPTIMIZATIONS.map((o) => `${o.id}=${isOptimizationEnabled(o.id) ? 'on' : 'off'}`).join(' ');
  emit(`demo=${activeDemo ?? 'none'} ${switches}`);
  timings.resetKernelTimings();
  await audioSleep(seconds * 1000);
  const entries = timings.getKernelTimings();
  const render = entries.find((e) => e.id === 0);
  if (!render || !render.frames) {
    emit('no audio rendered (is the build missing the render-timing patch?)');
    return;
  }
  const usPer128 = ((render.avgUs * render.count) / render.frames) * 128;
  emit(
    `render: load ${render.loadPct?.toFixed(1)}% avg, ${render.maxLoadPct?.toFixed(0)}% worst callback, ` +
      `${render.overBudget} over budget, ${usPer128.toFixed(0)} us per 128 frames ` +
      `(${render.count} callbacks of ~${Math.round(render.frames / render.count)} frames)`,
  );
  for (const e of entries) {
    if (e.id !== 0 && e.count > 0) {
      emit(`  kernel ${e.name}: ${e.avgUs.toFixed(1)} us avg, ${e.maxUs.toFixed(0)} us max, ${e.count} calls`);
    }
  }
}

export async function toggleStrudelProofOfLife(): Promise<boolean> {
  const { scheduler: s } = await ensureSchedulerReady();

  if (activeDemo === 'synth') {
    s.stop();
    activeDemo = null;
    return false;
  }

  // DEVICE-VERIFIED CRASH (2026-09-24): this pattern used to include
  // .room(0.6) to exercise the AudioContext/reverb polyfill fix. Pulled the
  // actual crash report after a report of "the first Strudel button
  // crashes" and found a real SIGSEGV, not a JS error: faulting thread
  // AURemoteIO::IOThread, `audioapi::ConvolverNode::performConvolution()`
  // -> `audioapi::ThreadPool::wait()` -> null-pointer dereference. This is
  // inside react-native-audio-api's own native ConvolverNode -- the same
  // component already confirmed to have two open, unmerged upstream bugs
  // (see rnGlobalPolyfills.ts) for the *silent* reverb issue. This is a
  // more severe symptom of the same broken component: not just "no
  // sound," an outright native crash under some trigger condition (likely
  // related to the shared-scheduler refactor causing repeated
  // regeneration of the same orbit's reverb node -- not fully root-caused,
  // and not something fixable from application code either way). Removed
  // .room() from every demo pattern in this file as a result -- it's not
  // safe to leave in something a user is expected to press repeatedly.
  const pattern = (note('c3 eb3 g3 c4') as { s: (s: string) => { cutoff: (n: number) => unknown } })
    .s('sawtooth')
    .cutoff(800);
  s.setPattern(pattern);
  s.start();
  activeDemo = 'synth';
  return true;
}

// The REAL default sample set strudel.cc itself loads — confirmed via
// felixroos/dough-samples' own README, not guessed. An earlier version of
// the sample demo only loaded `github:tidalcycles/dirt-samples`, which is
// NOT what strudel.cc actually defaults to (that's just one of six); it
// also used `s("bd sn")`, where "sn" and "sd" are genuinely different
// dirt-samples entries — "sn" resolves to a raw synth-patch preset
// (`sn/ST0T0S0.wav`), "sd" to an actual Elektron Analog Rytm drum-machine
// recording (`sd/rytm-00-hard.wav`) — confirmed by fetching dirt-samples'
// own strudel.json manifest directly. Both bugs compounded into a much
// worse-sounding snare than real strudel.cc. `tidal-drum-machines.json`
// alone has no plain "bd"/"sd" keys (684 keys, all machine-prefixed like
// "AkaiLinn_bd" — confirmed by fetching it), so a plain `s("bd sd")` still
// resolves through Dirt-Samples.json regardless, but loading the full
// default set matters for anything using named drum machines or other
// categories (piano, EmuSP12, vcsl, mridangam). Each `samples()` call
// here only fetches a small JSON manifest and registers names — actual
// audio files are fetched+decoded lazily on first trigger (sampler.mjs's
// own loadBuffer/loadCache) — so loading all six is cheap, not six times
// the audio-loading cost.
//
// Loaded SEQUENTIALLY, matching strudel.cc's own real load order —
// verified directly (ran superdough's actual samples()/getSound() against
// both a sequential and a Promise.all load in Node) that for "bd"/"sd"
// specifically, both orders resolve identically (only EmuSP12.json
// defines those two plain names among all six — no overlap to race), so
// this wasn't the cause of a reported sound difference. But other names
// DO overlap across these manifests, so Promise.all's non-deterministic
// finish order was still a real, if not-yet-hit, correctness bug — fixed
// here regardless.
//
// Factored out (originally inline in toggleStrudelSamplePattern) once a
// second demo (the transient-shaper effect demo, which needs a real drum
// sample to actually demonstrate an attack transient — a sustained
// sawtooth arpeggio barely has one) also needed the sample bank loaded
// first.
async function ensureSampleBankLoaded(): Promise<void> {
  if (sampleBankLoaded) {
    return;
  }
  const doughSamplesBase = 'https://raw.githubusercontent.com/felixroos/dough-samples/main/';
  for (const manifest of ['tidal-drum-machines.json', 'piano.json', 'Dirt-Samples.json', 'EmuSP12.json', 'vcsl.json', 'mridangam.json']) {
    await samples(`${doughSamplesBase}${manifest}`);
  }
  sampleBankLoaded = true;
}

export async function toggleStrudelEvaluateTest(): Promise<boolean> {
  const { scheduler: s } = await ensureSchedulerReady();

  if (activeDemo === 'evaluate') {
    s.stop();
    activeDemo = null;
    return false;
  }

  // Real Strudel usage (the browser REPL, loading a saved pattern from
  // text) goes through evaluate() -- turning a raw pattern-code STRING
  // into a running pattern -- not direct JS API calls like every other
  // demo in this file. evaluate() (@strudel/core/evaluate.mjs) resolves
  // to safeEval(), which runs the code via `Function(body)()`. Flagged as
  // an open question earlier this session (see CLAUDE.md's effect-surface
  // audit): Hermes restricts *direct/local* eval (which can read/write
  // local variables of the calling scope) but should support the
  // Function() constructor form specifically, since that's exactly the
  // "safe" form safeEval() was written to use -- never actually confirmed
  // on-device until this demo.
  //
  // Function(body)() evaluates in GLOBAL scope, not this module's own
  // scope, so `note`/`s` need to be resolvable as real globals for the
  // code string to reference them by name -- same reason a real browser
  // REPL relies on evalScope() to install the whole pattern API onto
  // globalThis before evaluating anything. Assigned directly here rather
  // than via evalScope(import(...)) to sidestep a separate, unrelated
  // question (whether Metro's bundler supports dynamic `import()` at all)
  // that has nothing to do with what this demo is actually testing.
  (globalThis as Record<string, unknown>).note = note;
  (globalThis as Record<string, unknown>).s = sound;

  const { pattern } = (await evaluate('note("c3 eb3 g3 c4").s("sawtooth").cutoff(800)')) as { pattern: unknown };
  s.setPattern(pattern);
  s.start();
  activeDemo = 'evaluate';
  return true;
}

export async function toggleStrudelSamplePattern(): Promise<boolean> {
  const { scheduler: s } = await ensureSchedulerReady();

  if (activeDemo === 'sample') {
    s.stop();
    activeDemo = null;
    return false;
  }

  await ensureSampleBankLoaded();

  const pattern = sound('bd sd') as unknown;
  s.setPattern(pattern);
  s.start();
  activeDemo = 'sample';
  return true;
}

export async function toggleStrudelEffectSurfaceTest(): Promise<boolean> {
  const { scheduler: s } = await ensureSchedulerReady();

  if (activeDemo === 'effects') {
    s.stop();
    activeDemo = null;
    return false;
  }

  // Exercises the effects flagged in CLAUDE.md's "Effect-surface audit" as
  // built from already-confirmed native react-native-audio-api primitives
  // (BiquadFilter/GainNode/ConstantSourceNode/StereoPanner) but never
  // actually triggered through a REAL Strudel pattern parameter before —
  // only via isolated native-node demo buttons. .room() deliberately
  // excluded (known upstream-blocked, see rnGlobalPolyfills.ts).
  const pattern = note('c3 eb3 g3 c4')
    .s('sawtooth')
    .cutoff(2000)
    .pan(0.2)
    .phaser(4)
    .phaserdepth(0.8)
    .vowel('a')
    .tremolo(6)
    .compressor('-20:20:10:.002:.02');
  s.setPattern(pattern);
  s.start();
  activeDemo = 'effects';
  return true;
}

export interface EffectDemo {
  id: string;
  label: string;
  description: string;
  buildPattern: () => unknown | Promise<unknown>;
  // A/B: run this demo with the original JS worklet versions of shape/distort instead of the native wave-shaper ones.
  jsWorklets?: boolean;
}

// One real-Strudel-pattern demo per effect, isolated — the combined test
// above (six effects stacked) reported as "very faint and clipped" on
// on-device, and stacking six gain-affecting effects (compressor,
// tremolo's depth-modulated gain, vowel's narrow-band summing, phaser's
// own filtering) is plausibly just expected when combined, not a bug —
// but that can't be told apart from a real per-effect problem without
// testing each in isolation first. Also covers every other named effect
// in superdough's fx surface not yet exercised through a real pattern
// parameter (crush/coarse/shape/distort/djf/transient were previously
// only tested via isolated native AudioWorkletNode demo buttons wired
// directly, not through the pattern-chain method that real Strudel usage
// actually goes through — a different code path in superdough.mjs).
// .room() deliberately excluded entirely — confirmed to crash the app
// natively, not just produce no sound, see toggleStrudelProofOfLife's
// comment above.
export const effectDemos: EffectDemo[] = [
  {
    id: 'effect-cutoff',
    label: 'Cutoff (lowpass)',
    description: '.cutoff(1200) — BiquadFilter lowpass, already confirmed as a native primitive; first real-pattern exercise.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').cutoff(1200),
  },
  {
    id: 'effect-hcutoff',
    label: 'Highpass',
    description: '.hcutoff(800) — BiquadFilter highpass.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').hcutoff(800),
  },
  {
    id: 'effect-bandf',
    label: 'Bandpass',
    description: '.bandf(1000).bandq(6) — BiquadFilter bandpass.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').bandf(1000).bandq(6),
  },
  {
    id: 'effect-vowel',
    label: 'Vowel Filter',
    description: '.vowel("a") — superdough\'s own BaseAudioContext.prototype.createVowelFilter patch, fixed earlier this session (needed the GainNode + BaseAudioContext polyfills).',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').vowel('a'),
  },
  {
    id: 'effect-tremolo',
    label: 'Tremolo',
    description: '.tremolo(6).tremolodepth(0.8) — GainNode amplitude-modulated by an LFO.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').tremolo(6).tremolodepth(0.8),
  },
  {
    id: 'effect-compressor',
    label: 'Compressor',
    description: '.compressor("-20:20:10:.002:.02") — real DynamicsCompressorNode, already confirmed standalone; first real-pattern exercise.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').compressor('-20:20:10:.002:.02'),
  },
  {
    id: 'effect-pan',
    label: 'Pan',
    description: '.pan("0.1 0.9 0.1 0.9") — StereoPannerNode, alternating hard left/right per note.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').pan('0.1 0.9 0.1 0.9'),
  },
  {
    id: 'effect-phaser',
    label: 'Phaser',
    description: '.phaser(4).phaserdepth(0.8) — a chain of BiquadFilters swept by an LFO.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').phaser(4).phaserdepth(0.8),
  },
  {
    id: 'effect-crush',
    label: 'Crush (via pattern)',
    description: '.crush(4) — crush-processor worklet, already confirmed via an isolated native demo; first real-pattern exercise.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').crush(4),
  },
  {
    id: 'effect-coarse',
    label: 'Coarse (native C++)',
    description: '.coarse(8) — coarse-processor running as a C++ kernel (no JS on the audio thread).',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').coarse(8),
  },
  {
    id: 'effect-coarse-js',
    label: 'Coarse (JS worklet, A/B)',
    description: '.coarse(8) — the original JS worklet version, for comparing against the C++ kernel above.',
    jsWorklets: true,
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').coarse(8),
  },
  {
    id: 'effect-shape',
    label: 'Shape (native wave shaper)',
    description: '.shape(0.5) — shape-processor worklet, already confirmed via an isolated native demo; first real-pattern exercise.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').shape(0.5),
  },
  {
    id: 'effect-distort',
    label: 'Distort (native wave shaper)',
    description: '.distort(0.6) — distort-processor worklet, already confirmed via an isolated native demo; first real-pattern exercise.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').distort(0.6),
  },
  {
    id: 'effect-shape-js',
    label: 'Shape (JS worklet, A/B)',
    description: '.shape(0.5) — the original JS worklet version, for comparing against the native wave-shaper one above.',
    jsWorklets: true,
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').shape(0.5),
  },
  {
    id: 'effect-distort-js',
    label: 'Distort (JS worklet, A/B)',
    description: '.distort(0.6) — the original JS worklet version, for comparing against the native wave-shaper one above.',
    jsWorklets: true,
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').distort(0.6),
  },
  {
    id: 'effect-distort-fold',
    label: 'Distort fold (native wave shaper)',
    description: '.distort("3:0.6:fold") — fold algorithm, the kind most sensitive to the wave shaper input clamp.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').distort('3:0.6:fold'),
  },
  {
    id: 'effect-distort-fold-js',
    label: 'Distort fold (JS worklet, A/B)',
    description: '.distort("3:0.6:fold") — the original JS worklet version.',
    jsWorklets: true,
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').distort('3:0.6:fold'),
  },
  {
    id: 'stress-distort-native',
    label: 'Stress: 6-note chord + distort (native)',
    description: 'Six simultaneous voices each through distort, with the native wave shaper. Listen for blips/drift; compare with the JS version below.',
    buildPattern: () => note('<[c3,eb3,g3,bb3,d4,f4] [ab2,c3,eb3,g3,bb3,d4]>').s('sawtooth').distort(0.6),
  },
  {
    id: 'stress-distort-js',
    label: 'Stress: 6-note chord + distort (JS worklet)',
    description: 'Same six-voice chord through the original JS worklet distort. Expect blips/drift if the JS cost really stacks.',
    jsWorklets: true,
    buildPattern: () => note('<[c3,eb3,g3,bb3,d4,f4] [ab2,c3,eb3,g3,bb3,d4]>').s('sawtooth').distort(0.6),
  },
  {
    id: 'effect-delay',
    label: 'Delay (via pattern)',
    description: '.delay(0.5).delaytime(0.25).delayfeedback(0.5) — our worklet-based FeedbackDelayNode via BaseAudioContext.prototype.createFeedbackDelay, already confirmed via an isolated native demo; first real-pattern exercise.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').delay(0.5).delaytime(0.25).delayfeedback(0.5),
  },
  {
    id: 'effect-djf',
    label: 'DJ Filter (via pattern)',
    description:
      '.djf("0.9 0.5 0.1 0.5") — djf-processor worklet, swept bright -> bypass -> muffled -> bypass across the 4 notes so there\'s something to compare against (a static value gave no reference point).',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').djf('0.9 0.5 0.1 0.5'),
  },
  {
    id: 'effect-transient',
    label: 'Transient Shaper (via pattern)',
    description:
      's("bd*4").transient("1:-1") — a sustained sawtooth arpeggio barely has an attack transient to shape, so this one uses a real drum sample instead (needs the same sample bank as the Sample Pattern demo) with a sharp contrast: attack boosted hard, sustain pulled down. transsustain is NOT a separate chainable method (confirmed via controls.mjs — only "transient" has its own registerControl call); the mini-notation colon form passes both values together, same convention as the compressor demo above.',
    buildPattern: async () => {
      await ensureSampleBankLoaded();
      return sound('bd*4').transient('1:-1');
    },
  },
  {
    id: 'effect-room',
    label: 'Reverb (EXPERIMENTAL)',
    description:
      'note("c3 eb3 g3 c4").s("sawtooth").room(0.6) — EXPERIMENTAL on mobile. .room() was removed from every demo because it produced silence and then a native ConvolverNode SIGSEGV (upstream bugs, PRs #1308/#1309). The silence may have been the fan-out bug fixed since (reverb is fed by the same send tap as delay), so this button re-tests it. If the app crashes, it is the upstream ConvolverNode bug; leave reverb disabled.',
    buildPattern: () => note('c3 eb3 g3 c4').s('sawtooth').room(0.6),
  },
  {
    id: 'effect-room-long',
    label: 'Long reverb (.roomsize(4))',
    description:
      'note("c3 ~ g3 ~").s("sawtooth").room(0.7).roomsize(4) — a 4 s reverb. Compare with the "Algorithmic reverb (FDN)" switch on and off (it applies from the next start): convolution is capped at 0.6 s, the FDN plays the full 4 s at the same CPU cost as a short one.',
    buildPattern: () => note('c3 ~ g3 ~').s('sawtooth').room(0.7).roomsize(4),
  },
  {
    id: 'noise-crackle',
    label: 'Crackle noise',
    description:
      's("crackle*8").density("<0.05 0.2>") — superdough regenerates a 2 s random buffer on every crackle note (~3 ms of JS each). Compare with the "Crackle buffer pool" switch on and off; it should sound the same.',
    buildPattern: () => sound('crackle*8').density('<0.05 0.2>'),
  },
  {
    id: 'effect-ladder',
    label: 'Ladder filter',
    description: '.lpf(800).ftype("ladder") — the Moog-style ladder filter processor.',
    buildPattern: () => note('c2 eb2 g2 c3').s('sawtooth').lpf(800).ftype('ladder'),
  },
  {
    id: 'effect-supersaw',
    label: 'Supersaw',
    description: 's("supersaw") — detuned multi-voice sawtooth oscillator.',
    buildPattern: () => note('c3 eb3 g3 c4').s('supersaw'),
  },
  {
    id: 'effect-pulse',
    label: 'Pulse oscillator',
    description: 's("pulse") — the pulse-width oscillator.',
    buildPattern: () => note('c3 eb3 g3 c4').s('pulse'),
  },
];

// Every effect that now runs natively (C++ kernel or wave shaper) gets a "(native)" label plus a JS-worklet twin so the two
// can be compared by ear. The twin runs with jsWorklets: true (see toggleEffectDemo).
const NATIVE_TWIN_IDS = [
  'effect-crush',
  'effect-transient',
  'effect-djf',
  'effect-compressor',
  'effect-tremolo',
  'effect-delay',
  'effect-ladder',
  'effect-supersaw',
  'effect-pulse',
];
for (const id of NATIVE_TWIN_IDS) {
  const base = effectDemos.find((d) => d.id === id);
  if (!base) continue;
  effectDemos.push({
    ...base,
    id: `${id}-js`,
    label: `${base.label} (JS worklet, A/B)`,
    description: `${base.description} — JS worklet version, for comparing against the native one.`,
    jsWorklets: true,
  });
  base.label = `${base.label} (native)`;
}

export async function toggleEffectDemo(id: string): Promise<boolean> {
  const { scheduler: s } = await ensureSchedulerReady();

  if (activeDemo === id) {
    s.stop();
    activeDemo = null;
    return false;
  }

  const demo = effectDemos.find((d) => d.id === id);
  if (!demo) {
    throw new Error(`unknown effect demo id: ${id}`);
  }

  setNativeShapersEnabled(!demo.jsWorklets);
  setNativeKernelsEnabled(!demo.jsWorklets);
  s.setPattern(await demo.buildPattern());
  s.start();
  activeDemo = id;
  return true;
}
