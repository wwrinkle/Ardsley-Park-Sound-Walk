# Tech debt

Anti-patterns and shortcuts we chose to leave for now (CLAUDE.md, "Anti-patterns: surface them"). Each entry says
what it is, where, why it matters and the proposed fix. Remove an entry once it's fixed.

## One AudioContext per app lifetime: an upstream event-queue limit (2026-11-20)

- **Where:** `rn-web-audio-compat/tone`, imported first by `apps/walker/src/audioEnvironment.native.ts` (the only place a
  context is created on a device), and anything that might create another (a walk restart, an audio reset after an
  interruption, a preview player). The walker and the zone preview share Tone's one context today.
- **What:** react-native-audio-api 1.0.1 drops **every** audio-thread event after about six `AudioContext`s in an app's
  lifetime: each context claims a block of a 256-entry event queue that is never recycled
  (`events/AudioEventHandlerRegistry.h`, `kDispatchCapacity`). Found with rn-web-audio-compat's conformance suite on the
  Pixel (branch `rnaa-1.0`, docs/FINDINGS.md "Audio-thread events stop after about six contexts"). A minimal repro
  (2026-11-20, Pixel 10) loses every event from the **5th** context on, in two runs. The count depends on how many events
  each context sends. **0.13.6 isn't affected** (40 of 40 contexts fired): it has one producer token for the whole
  registry, while 1.0 gives every context its own, and each new token claims queue blocks.
- **Why it matters:** the walker is on 1.0.1 now (the Tone.js cut-over, 2026-11-22). It's fine while it keeps one
  context, made once by `rn-web-audio-compat/tone`. But `onended` and `onpositionchanged` die silently once the limit
  is hit, and Tone's clock (driven from the audio thread by `startTone()` so it survives the screen lock) ticks on
  them, so the music would stop being scheduled with no error. Not yet verified: whether a JS reload in development starts a fresh queue (expected, since the native module is
  reinstalled).
- **Proposed fix:** keep one context for the app's lifetime (reuse it across walks; never recreate it; ARCHITECTURE.md
  section 4). Upstream: filed as https://github.com/software-mansion/react-native-audio-api/issues/1487 (2026-11-20),
  with a public repro repo, https://github.com/wwrinkle/rnaa-event-queue-repro (a `ConstantSourceNode` with `onended`
  and `stop(now + 0.05)`, one context after another; verified on the Pixel 10). **Fixed upstream, not yet released:**
  PR #1489 (release the producer token on context close, share one for non-audio threads) merged into `release/1.0`,
  and the issue closed 2026-11-25 with the merge into `main` (#1499). npm `latest` is still 1.0.1 (nightlies only).
  When a release ships: upgrade RNAA (`/upgrade-pinned-deps`), re-run the repro on the Pixel, and remove this entry.
- **Put off because:** the fix is upstream's and is on its way; until then, one context is easy to keep.

<!-- Entry template:

## <Short name> (<date found>)

- **Where:** file(s) / module
- **What:** the pattern
- **Why it matters:** the bug or risk it invites
- **Proposed fix:** the plan, or what to investigate
- **Put off because:** the reason

-->
