# Web Audio compat layer — status and testing checklist

This is the actual source of truth for what's built vs. what's confirmed
working on a real device. `CLAUDE.md` has the architecture story; this file
is the checklist to work through.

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

## Shim-built: implemented, parity-tested against superdough's real source, NOT yet device-tested

Each of these has a Jest test (`src/audio/worklets/processors/__tests__/`)
comparing numeric output against superdough's actual, unmodified processor
class — not a reimplementation compared to itself. That proves the DSP math
is right. It does **not** prove the real-time worklet plumbing works
correctly on-device for each one — that's what this checklist is for.

**⚠ Regression note (2026-09-24)**: adding automation support briefly
crashed *every* shim-built button except Transient Shaper (the only
zero-parameter processor) — a missing `'worklet'` directive on
`computeAutomatedValue`, called unguarded outside the existing try/catch.
Fixed same day (see CLAUDE.md's "LiveAudioParam needed real automation
methods" section, "CONFIRMED CRASH" addendum). Everything below marked
`[x]` was confirmed *before* this regression — technically all of it
needs a quick re-confirmation pass now that the fix is in, not just the
items below still marked `[ ]`, even though nothing about those items
themselves changed.

- [ ] **Ladder Filter Envelope** (new demo, exercises `LiveAudioParam`'s
      new `setValueAtTime`/`exponentialRampToValueAtTime` automation
      support) — confirmed by reading superdough's real source that
      `helpers.mjs`'s `getParamADSR` calls these methods directly on
      worklet params (e.g. the ladder filter's `frequency`); before
      2026-09-24 `LiveAudioParam` only had a plain `.value`, so any real
      pattern using a filter-cutoff envelope would have thrown. See
      CLAUDE.md's "LiveAudioParam needed real automation methods" section
      for the full finding, including two related gaps found but not
      fixed this pass (pooling can't find named-property params via
      `instanceof AudioParam`; `WeakRef` support in Hermes unverified).
      Covered by Jest tests (`src/audio/worklets/__tests__/
      liveAudioParam.test.ts`) proving the scheduling math is correct.
      **Two bugs found and fixed in sequence on-device**: first the
      `computeAutomatedValue` crash (above), then — once that was out of
      the way — a real accumulation bug where three scheduled events in
      one synchronous burst collapsed down to just the last one (schedule
      read back from its own SharedValue immediately after writing it,
      unreliable within one JS-thread tick — see CLAUDE.md's "Second bug,
      same day" addendum). Both fixed; **still not yet confirmed on a
      real worklet on-device** — press this button and listen for a
      smooth low→high→low filter sweep (compare against `web-demo`'s identical
      demo, real native `AudioParam` automation, already known-correct).
- [ ] **Pulse Oscillator** (`pulse-oscillator`) — device-tested
      2026-09-24: no sound at all. Found and fixed a real bug, the same
      class as the original ladder crash: `applySemitoneDetuneToFrequency`
      was declared as a sibling module-level `const`, referenced from
      *inside* `process()` — a worklet-tagged function referencing a
      top-level binding outside its own body isn't reliably captured
      across the runtime boundary (see CLAUDE.md's "real-time worklets"
      crash section). Fixed by nesting it inside `process()`, matching
      every other helper in this file. **Not yet re-confirmed on-device**
      — fix is applied but unbuilt as of this writing. A sweep of every
      other processor for this same pattern (sibling top-level
      const/function referenced from inside a worklet-tagged `process()`)
      turned up nothing else — `compressorProcessor.ts` and
      `distortProcessor.ts` both have top-level helpers, but neither is
      referenced from inside `process()` (compressor's `process` has its
      own nested duplicate; distort's `process` only reads
      `state.algorithmIndex`, a plain number resolved once in
      `createState()` on the JS thread, which is a safe context to
      reference top-level bindings from since it isn't itself a worklet).
- [ ] **Supersaw Oscillator** (`supersaw-oscillator`) — same bug and same
      fix as Pulse Oscillator above (`applySemitoneDetuneToFrequency` was
      the culprit here too). **Not yet re-confirmed on-device.** Also
      stateful (per-voice phase array). Also the only processor in this
      pass that uses `.port.postMessage()` — confirms the SharedValue-backed
      mailbox in `webAudioShim.ts` actually works on-device, not just in
      the constructed-but-never-called sense. Real superdough constructs
      this node with `{ outputChannelCount: [2] }` (stereo L/R written
      separately); `react-native-audio-api`'s `createWorkletSourceNode`
      has no equivalent option in its public API (checked
      `BaseAudioContext.ts` — no channel-count param at all), so
      `supersawOscillatorProcessor.ts` defensively collapses to mono
      (`output.length > 1 ? output[1] : output[0]`) when only one channel
      is provided. Expect it to sound narrower/more mono on-device than in
      `web-demo` — that's a real library gap, not a bug to chase.
- [x] **Dynamics Compressor** (`compressorNode.ts`'s `DynamicsCompressorNode`)
      — confirmed working, matches web-demo. Not registered through the
      `AudioWorkletNode` registry at all; its own dedicated class with
      named `.threshold`/`.ratio`/`.knee`/`.attack`/`.release` params,
      matching how superdough actually constructs it
      (`new DynamicsCompressorNode(ac, {})`, not `getWorklet()`).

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

## Not part of this pass at all

- **Real Strudel integration** — actually importing `@strudel/*` +
  `superdough` and getting a pattern string (`s("bd sn").crush(4)`) to
  parse and play. Deliberately out of scope for this pass (see CLAUDE.md);
  everything above is "the compat layer Strudel would need," not Strudel
  itself.
- **`globalThis.AudioWorkletNode = ...` / `context.audioWorklet.addModule`
  stub** (`installWebAudioShim` in `webAudioShim.ts`) — written, not
  called anywhere. This is the step that would let superdough's own
  unmodified source resolve to this shim; only matters once real Strudel
  integration starts.
- Building the actual app (screens, zone logic, etc.) — still deferred.
