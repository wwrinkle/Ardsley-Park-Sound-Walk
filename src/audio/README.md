# Web Audio compat layer — status and testing checklist

This is the actual source of truth for what's built vs. what's confirmed
working on a real device. `CLAUDE.md` has the architecture story; this file
is the checklist to work through. For a member-by-member Web Audio API
coverage table (what RNAA provides, what our shims provide, what Strudel
uses, where each piece lives), see `WEB_AUDIO_COVERAGE.md`.

## How to test

1. Trigger a build: `gh workflow run ios-sideload-build.yml` (from the repo
   root), wait for it to go green.
2. `npm run ios:fetch-ipa && npm run sideload:install` to get it on your
   device.
3. Open the app — it's currently `App.tsx`'s demo harness, one button per
   row below. For each one: does it play (no crash, no silence when it
   shouldn't be silent)? Does it sound *right*?
4. For the "sound right?" question, run the web reference alongside it:
   `cd web-demo && npm install && npm run dev`, open the printed
   `localhost` URL in a browser, press the same-named button. Real Web
   Audio API vs. the RNAA shim, same params — they won't be sample-exact
   (different engines, different block sizes) but should be unmistakably
   the same effect. A clearly different sound (or one side dead silent)
   means something's actually wrong, not just an implementation-detail
   difference.
5. Check the box below. If something's broken, that's the next thing to
   fix — come back to this file to report what you heard.

## Native nodes (react-native-audio-api's own, no shim involved)

These don't need this checklist's kind of scrutiny — they're the library's
own implementation, not this project's code — but are listed since the demo
app exercises them for contrast against the shim-built ones.

- [x] Oscillator + Gain — confirmed working (part of every other test)
- [x] Biquad Lowpass — confirmed working
- [x] Delay + Feedback — confirmed working *as designed*: single delayed
      tap, no repeats. That's not a bug to fix, it's react-native-audio-api's
      permanent graph-cycle limitation on display — see "Feedback Delay"
      below and CLAUDE.md's "The native graph rejects cycles".
- [x] Stereo Panner — confirmed working (best judged with headphones; on a
      single phone speaker a left→right pan is heard as a volume
      fade, which is the expected/correct result of one channel
      attenuating, not a separate bug)
- [x] **Sample Playback** (`context.decodeAudioData()` + `createBufferSource()`)
      — **confirmed working on-device (2026-09-24), matches web-demo.**
      Tests the real pathway superdough uses for every drum/instrument
      sample (`sampler.mjs`: `fetch(url)` → `ArrayBuffer` →
      `ac.decodeAudioData()` → `ac.createBufferSource()` → `.buffer =` /
      `.playbackRate.value =` → `.start()`) — all fully spec-shaped and
      working natively in `react-native-audio-api`, **zero shim code
      needed**. This was the single biggest open question standing
      between the current shim and real Strudel patterns (most of which
      are sample-based, not synth-based) — it's resolved, and favorably.
      Only tested with a synthesized-in-JS WAV so far (`src/audio/
      testWav.ts`, no bundled asset or network fetch); still worth a
      follow-up pass with a real fetched sample URL once actual sample
      banks are in play, to confirm the network/remote-decode path too —
      the local-ArrayBuffer path proven here doesn't exercise
      `fetch()`+the URL-string branch of `decodeAudioData()`.

## Shim-built: confirmed working on-device

- [x] **Bitcrush** (`crush-processor`) — confirmed working, including
      through a real screen-lock test (the spike that validated this whole
      architecture — see CLAUDE.md).
- [x] **Ladder Filter** (`ladder-processor`) — confirmed working. Hit and
      fixed a real crash + a real silent-failure bug along the way — see
      CLAUDE.md's "real-time worklets" section before touching this one or
      porting a new stateful processor; the lessons there apply generally.
- [x] **Feedback Delay** (`feedbackDelay.ts`'s `FeedbackDelayNode`) —
      confirmed working, full decaying repeat train, matching `web-demo`'s
      real Web Audio reference closely enough to be indistinguishable by
      ear (same params: `wet=1.0, delay=0.22s, feedback=0.45`). Two real
      bugs found and fixed along the way, both documented in CLAUDE.md:
      (1) the original design used a native `DelayNode`+`GainNode` graph
      cycle, which `react-native-audio-api` silently rejects — see "The
      native graph rejects cycles"; rewritten as a from-scratch real-time
      delay line with its own circular buffer instead. (2) Even after
      that, it stayed silent/single-tap — turned out
      `react-native-audio-api` stops invoking a node's callback shortly
      after its upstream source stops, with no tail-time/keep-alive
      mechanism, so any caller using this node (or any effect with a
      decay tail) must keep an upstream source scheduled for as long as
      the tail needs to ring out — see "No tail-time". **The plain native
      "Delay + Feedback" demo stays single-tap-only on mobile
      permanently** — that's the library's own graph-cycle limitation,
      not fixable from here, and not what real delay usage should route
      through; `FeedbackDelayNode` is the one meant to actually be used
      (and is designed to transparently override superdough's own broken
      version via `installFeedbackDelay()` once that's wired up).
- [x] **Coarse** (`coarse-processor`) — confirmed working, matches web-demo.
- [x] **Shape** (`shape-processor`) — confirmed working, matches web-demo.
- [x] **Distort** (`distort-processor`) — confirmed working, matches
      web-demo. `processorOptions.algorithm` reaches the worklet correctly.
- [x] **LFO** (`lfo-processor`) — confirmed working, matches web-demo.
      Confirms `WorkletSourceNode` + auto-`.start()`, and connecting a
      source-style node's output to a `GainNode`'s `.gain` param
      (modulation, not another node's audio input) both work correctly.
- [x] **Envelope** (`envelope-processor`) — confirmed working, matches
      web-demo. Same connect-to-AudioParam pattern as LFO, plus the
      `begin`/`end`/`currentTime` lifecycle-gating logic.
- [x] **Transient shaper** (`transient-processor`) — confirmed working,
      matches web-demo. Effect-style with *no live AudioParams at all* —
      confirms construction-time `processorOptions` config reaches the
      worklet correctly.
- [x] **Ladder Filter Envelope** (exercises `LiveAudioParam`'s
      `setValueAtTime`/`exponentialRampToValueAtTime` automation support)
      — confirmed working 2026-09-24: smooth low→high→low filter sweep,
      matching `web-demo`'s real native `AudioParam` reference. Two real
      bugs found and fixed on the way here (both documented in full in
      CLAUDE.md's "LiveAudioParam needed real automation methods"
      section): (1) a missing `'worklet'` directive on
      `computeAutomatedValue` crashed every shim-built button except
      Transient Shaper (the only zero-parameter processor) the first time
      automation support was added; (2) once that was fixed, the
      schedule was collapsing to just its last scheduled event (a
      read-modify-write race against its own `SharedValue`) — fixed by
      making the event list a plain JS array, `SharedValue` write-only.
      Two related gaps found but not fixed this pass: pooling can't find
      named-property params via `instanceof AudioParam`
      (`DynamicsCompressorNode`/`FeedbackDelayNode`); `WeakRef` support in
      Hermes for real node pooling is unverified.
- [x] **Pulse Oscillator** (`pulse-oscillator`) — confirmed working
      2026-09-24, matches web-demo. Found and fixed a real bug on the way:
      `applySemitoneDetuneToFrequency` was declared as a sibling
      module-level `const`, referenced from *inside* `process()` — the
      same class of bug as the original ladder crash (a worklet-tagged
      function referencing a top-level binding outside its own body isn't
      reliably captured across the runtime boundary). Fixed by nesting it
      inside `process()`, matching every other helper in the file. A
      sweep of every other processor for this same pattern turned up
      nothing else (`compressorProcessor.ts`/`distortProcessor.ts` both
      have top-level helpers, but neither is referenced from inside
      `process()` itself).
- [x] **Supersaw Oscillator** (`supersaw-oscillator`) — confirmed working
      2026-09-24, matches web-demo. Same bug and fix as Pulse Oscillator
      above. Also the only processor in this pass that uses
      `.port.postMessage()` — confirms the SharedValue-backed mailbox in
      `webAudioShim.ts` works on-device. Real superdough constructs this
      node with `{ outputChannelCount: [2] }` (stereo L/R written
      separately); `react-native-audio-api`'s `createWorkletSourceNode`
      has no equivalent option in its public API, so
      `supersawOscillatorProcessor.ts` defensively collapses to mono —
      confirmed it does sound narrower/more mono on-device than
      `web-demo`, matching the predicted (and accepted) library gap.
- [x] **Dynamics Compressor** (`compressorNode.ts`'s `DynamicsCompressorNode`)
      — confirmed working, matches web-demo. Not registered through the
      `AudioWorkletNode` registry at all; its own dedicated class with
      named `.threshold`/`.ratio`/`.knee`/`.attack`/`.release` params,
      matching how superdough actually constructs it
      (`new DynamicsCompressorNode(ac, {})`, not `getWorklet()`).

One unreproduced crash was reported during this final pass, cause
unknown, not yet investigated (no crash-log/syslog data captured for
it) — noted here to watch for, not chased blindly per the established
methodology (get real data before theorizing). If it recurs, pull
`pymobiledevice3 crash ls`/`crash pull` immediately after, before doing
anything else, to catch the native crash report while it's still there.

- [ ] **`ChannelMergerNode`/`ChannelSplitterNode` shim**
      (`src/audio/worklets/channelRoutingNodes.ts`) — found while wiring
      up real Strudel: superdough's default output routing
      (`SuperdoughOutput`, used for *every* sound, not optional)
      unconditionally builds a `ChannelMergerNode` and a
      `ChannelSplitterNode` per voice. `react-native-audio-api` has
      neither at all — confirmed absent from its exports and from
      `BaseAudioContext`, not a polyfill-ordering issue like the earlier
      Strudel-integration bugs. **Narrow shim, not a general
      implementation**: real per-channel-index routing isn't buildable
      as a thin wrapper here at all, since `react-native-audio-api`'s own
      `AudioNode.connect()` only has a single-argument signature —
      confirmed by reading its actual runtime implementation, not just
      its TS types. For the single-stereo-destination case (the only
      case this project has any use for — see below), superdough's
      channel-index arithmetic reduces to a pure pass-through, so both
      shims are just thin `GainNode` subclasses. **Known, permanent
      limitation, not a TODO**: multi-channel "orbit" routing (different
      pattern voices routed to different physical output channel pairs,
      e.g. orbit 0 → outputs 1-2, orbit 1 → outputs 3-4 on a multi-channel
      desktop audio interface) is not supported and isn't planned to be —
      a mobile app's output path (device speaker, headphones, Bluetooth/
      A2DP) is invariably stereo, so there's no physical destination for
      extra orbit channels to route to. Unlike the other unported-processor
      items below, this isn't deferred work waiting for a future pass;
      it's out of scope for what this app will ever actually output to.
      Wired in as a global polyfill (`rnGlobalPolyfills.ts`, same pattern
      as `OfflineAudioContext`) since superdough constructs both via bare
      `new ChannelMergerNode(...)`/`new ChannelSplitterNode(...)`, not
      through the context instance. **Not yet confirmed on-device.**

- [ ] **Reverb (`.room()`)** — **confirmed broken, blocked on an upstream
      `react-native-audio-api` bug, not ours to fix.** `superdough/
      reverb.mjs` gates the whole effect behind
      `typeof AudioContext !== 'undefined'`; polyfilled that in
      `rnGlobalPolyfills.ts` and confirmed the fix itself is correct — no
      crash, no error, clean startup. But A/B tested the identical pattern
      (`.room(0.6)`) against `web-demo`'s real browser reference: audible
      reverb on web, none at all on mobile. Traced the impulse-response
      generation path (the noise-decay buffer superdough builds and hands
      to the convolver) and ruled it out — it's synchronous, and
      `getChannelData()` on `react-native-audio-api` is a genuine live
      shared-memory view (confirmed by reading `AudioBufferHostObject.cpp`
      directly), not a detached copy. That leaves `ConvolverNode`'s actual
      FFT-based convolution DSP, and checking upstream confirms two
      **open, unmerged** PRs against it as of 2026-09-24 (after our
      installed `0.13.5`/`0.13.6`): one fixing an FFT Nyquist-component
      correctness bug, one (explicitly marked "NOT FINISHED") fixing a
      convolver channel-count-mismatch bug. `AudioContext` stays
      polyfilled (correct on its own), but `.room()` itself won't work
      until `react-native-audio-api` ships a release containing those
      fixes. See CLAUDE.md's "Real Strudel integration" section for the
      full trace.

      **Escalated (2026-09-24): this isn't just silent, it can crash the
      app.** A routine re-test of the original proof-of-life pattern
      (still using `.room(0.6)`) crashed with a real native SIGSEGV —
      pulled the crash report and confirmed it's entirely inside
      `react-native-audio-api`'s own `ConvolverNode` C++ code
      (`audioapi::ConvolverNode::performConvolution()` ->
      `audioapi::ThreadPool::wait()`, on the real audio render thread).
      Reproduced twice. `.room()` has been removed from every demo
      pattern in this project as a result — treat it as **crash-risk, not
      just non-functional**, anywhere in this codebase until upstream
      ships a fix.

- [x] **DJ Filter** (`djf-processor`, used by `.djf()`) — a single-knob
      DJ mixer-style crossfade filter (center = bypass, one direction
      sweeps toward low-pass/muffled, the other toward high-pass/thin).
      Found while auditing superdough's full effect surface: superdough
      registers **15** worklet processors total (confirmed by grepping
      every `registerProcessor(...)` call in `worklets.mjs`), but this one
      had been missed from tracking entirely — never ported, never listed
      as a known blocker either, just absent. Straightforward port, same
      difficulty tier as the other stateful processors (ladder, etc.) —
      no exotic dependencies. Parity-tested against superdough's real
      `DJFProcessor` (5 cases: bypass, both hipass positions, both lopass
      positions), confirmed matching on web. **Confirmed working
      on-device.**

## Explicitly not ported this pass — real blockers, not oversights

- **`wavetable-oscillator-processor`** — needs actual wavetable sample
  data (`options.frames`, sent via `.port.postMessage`) that isn't sourced
  anywhere in this project yet, plus ~18 phase-warp modes
  (`worklets.mjs`'s `WarpMode` enum) that are themselves a large amount of
  DSP work. Not a "port the math" problem like the others — a data
  dependency problem first.
- **`byte-beat-processor`** — the original evaluates user-supplied
  "bytebeat" expression code via `new Function(...)` per sample
  (`getByteBeatFunc` in `worklets.mjs`), receiving the code text through
  `.port.postMessage`. Hermes (React Native's JS engine) does not reliably
  support dynamic code evaluation the way a browser does — this would need
  a real expression parser/interpreter as a replacement, not a port. Not
  attempted.
- **`generic-processor`** — same `new Function(...)` problem as byte-beat,
  plus it also instantiates a whole separate synthesis system
  (`@kabelsalat/lib`'s UGEN graph) dynamically. Out of scope by a wide
  margin — this would be its own project.
- **`phase-vocoder-processor`** — extends `OLAProcessor` (an overlap-add
  framework) and uses `fft.js` for FFT-based time-stretch/pitch-shift. A
  substantial, self-contained DSP subsystem in its own right, not
  attempted this pass. Not architecturally blocked like the two above —
  just genuinely large; a reasonable next-processor candidate if the ones
  above get picked up again.

## Real Strudel integration — since done, confirmed on-device

**Update (2026-09-24): this section used to say real Strudel integration
was out of scope for this pass — that's since been attempted and
confirmed working end-to-end on-device, for both synth and sample
patterns.** Kept here for history; see CLAUDE.md's "Real Strudel
integration" and "Real sample-based patterns" sections for the full
story (worklet crashes, missing globals, the `@kabelsalat/web` packaging
bug, the `ChannelMergerNode`/`ConvolverNode` gaps, and the sample-bank/
sample-name mixup all found and fixed along the way).

- [x] **Synth-based pattern** (`note('c3 eb3 g3 c4').s('sawtooth').cutoff(800)`)
      — confirmed working on-device, screen-lock survival confirmed too
      (the core architectural bet this whole rewrite was made for).
      `.room()` was removed entirely after it was found to crash the app
      natively (a real `ConvolverNode` SIGSEGV, not just a no-op) — see
      CLAUDE.md, blocked on an upstream `react-native-audio-api` bug, not
      ours. User specifically wants reverb usable eventually — check
      in on the upstream PRs (#1308/#1309) periodically.
- [x] **Sample-based pattern** (`s("bd sd")`, real network fetch of the
      same 6-manifest default sample set strudel.cc itself loads) —
      confirmed working on-device: real fetch, real `decodeAudioData`,
      real playback, no errors.
- [x] **`evaluate()`** (turning a raw pattern-code string into a running
      pattern, via `@strudel/core`'s real `Function()`-constructor-based
      eval — not a direct JS API call) — confirmed working on both web
      and on-device. Hermes genuinely supports this form of dynamic eval.
      See CLAUDE.md's "Verified: evaluate()" section.
- [x] **Node pooling's `AudioParam` gap** — `LiveAudioParam` (our own
      automation shim, used by `DynamicsCompressorNode`, the only pooled
      node type that has it — `FeedbackDelayNode` is a per-orbit
      singleton, never pooled) wasn't recognized by `nodePools.mjs`'s
      `instanceof AudioParam` check, so stale automation could linger on
      a reused pooled compressor. Fixed via the same `Symbol.hasInstance`
      technique already used for `AudioWorkletNode`. Verified
      structurally, not via an on-device audible test (the symptom is
      hard to reliably reproduce by ear).

## Not part of this pass at all

- Building the actual app (screens, zone logic, etc.) — still deferred.
