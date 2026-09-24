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
import { repl, note } from '@strudel/core';
import { miniAllStrings } from '@strudel/mini';
import { webaudioOutput } from '@strudel/webaudio';
import { registerSynthSounds, setAudioContext, initAudio } from 'superdough';

interface StrudelScheduler {
  setPattern: (pattern: unknown) => void;
  start: () => void;
  stop: () => void;
}

let scheduler: StrudelScheduler | null = null;
let started = false;

export async function toggleStrudelProofOfLife(): Promise<boolean> {
  if (!scheduler) {
    const context = new AudioContext();

    installWebAudioShim(context);
    // Per CLAUDE.md's install-order note: must run after superdough's own
    // modules have evaluated. Already true here — this is the first
    // statement in this module's own body, after every import above has
    // already resolved — so this patch wins over superdough's own broken
    // feedbackdelay.mjs version, not the other way around.
    installFeedbackDelay();

    setAudioContext(context);
    miniAllStrings();
    registerSynthSounds();

    await initAudio({ disableWorklets: false });

    const { scheduler: s } = repl({
      defaultOutput: webaudioOutput,
      getTime: () => context.currentTime,
    }) as { scheduler: StrudelScheduler };
    scheduler = s;
  }

  if (!started) {
    // .room(0.6) — currently a known no-op on mobile (react-native-audio-
    // api's ConvolverNode has open upstream bugs; the AudioContext
    // polyfill this needed is correct, reverb itself isn't). Left in so
    // it's trivial to re-check once upstream ships a fix — see
    // rnGlobalPolyfills.ts and CLAUDE.md.
    const pattern = (
      note('c3 eb3 g3 c4') as {
        s: (s: string) => { cutoff: (n: number) => { room: (n: number) => unknown } };
      }
    )
      .s('sawtooth')
      .cutoff(800)
      .room(0.6);
    scheduler.setPattern(pattern);
    scheduler.start();
    started = true;
  } else {
    scheduler.stop();
    started = false;
  }

  return started;
}
