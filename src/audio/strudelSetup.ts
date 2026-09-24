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

import { AudioContext, OfflineAudioContext } from 'react-native-audio-api';
import { installWebAudioShim } from './worklets/webAudioShim';
import { installFeedbackDelay } from './worklets/feedbackDelay';
import { repl, note } from '@strudel/core';
import { miniAllStrings } from '@strudel/mini';
import { webaudioOutput } from '@strudel/webaudio';
import { registerSynthSounds, setAudioContext, initAudio } from 'superdough';

if (typeof (globalThis as { window?: unknown }).window === 'undefined') {
  (globalThis as unknown as { window: unknown }).window = globalThis;
}
if (typeof (globalThis as { OfflineAudioContext?: unknown }).OfflineAudioContext === 'undefined') {
  (globalThis as unknown as { OfflineAudioContext: unknown }).OfflineAudioContext = OfflineAudioContext;
}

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
    const pattern = (note('c3 eb3 g3 c4') as { s: (s: string) => { cutoff: (n: number) => unknown } })
      .s('sawtooth')
      .cutoff(800);
    scheduler.setPattern(pattern);
    scheduler.start();
    started = true;
  } else {
    scheduler.stop();
    started = false;
  }

  return started;
}
