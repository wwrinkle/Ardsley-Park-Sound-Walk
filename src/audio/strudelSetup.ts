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
import { installWebAudioShim } from './worklets/webAudioShim';
import { installFeedbackDelay } from './worklets/feedbackDelay';
import { repl, note, s as sound } from '@strudel/core';
import { miniAllStrings } from '@strudel/mini';
import { webaudioOutput } from '@strudel/webaudio';
import { registerSynthSounds, setAudioContext, initAudio, samples } from 'superdough';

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
let activeDemo: 'synth' | 'sample' | 'effects' | null = null;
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

  setAudioContext(ctx);
  miniAllStrings();
  registerSynthSounds();

  await initAudio({ disableWorklets: false });

  const { scheduler: s } = repl({
    defaultOutput: webaudioOutput,
    getTime: () => ctx.currentTime,
  }) as { scheduler: StrudelScheduler };
  scheduler = s;

  return { scheduler: s, context: ctx };
}

export async function toggleStrudelProofOfLife(): Promise<boolean> {
  const { scheduler: s } = await ensureSchedulerReady();

  if (activeDemo === 'synth') {
    s.stop();
    activeDemo = null;
    return false;
  }

  // .room(0.6) — currently a known no-op on mobile (react-native-audio-
  // api's ConvolverNode has open upstream bugs; the AudioContext polyfill
  // this needed is correct, reverb itself isn't). Left in so it's trivial
  // to re-check once upstream ships a fix — see rnGlobalPolyfills.ts and
  // CLAUDE.md.
  const pattern = (
    note('c3 eb3 g3 c4') as {
      s: (s: string) => { cutoff: (n: number) => { room: (n: number) => unknown } };
    }
  )
    .s('sawtooth')
    .cutoff(800)
    .room(0.6);
  s.setPattern(pattern);
  s.start();
  activeDemo = 'synth';
  return true;
}

export async function toggleStrudelSamplePattern(): Promise<boolean> {
  const { scheduler: s } = await ensureSchedulerReady();

  if (activeDemo === 'sample') {
    s.stop();
    activeDemo = null;
    return false;
  }

  if (!sampleBankLoaded) {
    // The REAL default sample set strudel.cc itself loads — confirmed via
    // felixroos/dough-samples' own README, not guessed. An earlier version
    // of this demo only loaded `github:tidalcycles/dirt-samples`, which is
    // NOT what strudel.cc actually defaults to (that's just one of six);
    // it also used `s("bd sn")`, where "sn" and "sd" are genuinely
    // different dirt-samples entries — "sn" resolves to a raw synth-patch
    // preset (`sn/ST0T0S0.wav`), "sd" to an actual Elektron Analog Rytm
    // drum-machine recording (`sd/rytm-00-hard.wav`) — confirmed by
    // fetching dirt-samples' own strudel.json manifest directly. Both
    // bugs compounded into a much worse-sounding snare than real
    // strudel.cc. `tidal-drum-machines.json` alone has no plain "bd"/"sd"
    // keys (684 keys, all machine-prefixed like "AkaiLinn_bd" — confirmed
    // by fetching it), so a plain `s("bd sd")` still resolves through
    // Dirt-Samples.json regardless, but loading the full default set
    // matters for anything using named drum machines or other categories
    // (piano, EmuSP12, vcsl, mridangam). Each `samples()` call here only
    // fetches a small JSON manifest and registers names — actual audio
    // files are fetched+decoded lazily on first trigger (sampler.mjs's
    // own loadBuffer/loadCache) — so loading all six is cheap, not six
    // times the audio-loading cost.
    //
    // Loaded SEQUENTIALLY, matching strudel.cc's own real load order —
    // verified directly (ran superdough's actual samples()/getSound()
    // against both a sequential and a Promise.all load in Node) that for
    // "bd"/"sd" specifically, both orders resolve identically (only
    // EmuSP12.json defines those two plain names among all six — no
    // overlap to race), so this wasn't the cause of a reported sound
    // difference. But other names DO overlap across these manifests, so
    // Promise.all's non-deterministic finish order was still a real,
    // if not-yet-hit, correctness bug — fixed here regardless.
    const doughSamplesBase = 'https://raw.githubusercontent.com/felixroos/dough-samples/main/';
    for (const manifest of ['tidal-drum-machines.json', 'piano.json', 'Dirt-Samples.json', 'EmuSP12.json', 'vcsl.json', 'mridangam.json']) {
      await samples(`${doughSamplesBase}${manifest}`);
    }
    sampleBankLoaded = true;
  }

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
