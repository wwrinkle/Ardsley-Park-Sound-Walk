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
- [x] Delay + Feedback — confirmed working
- [x] Stereo Panner — confirmed working

## Shim-built: confirmed working on-device

- [x] **Bitcrush** (`crush-processor`) — confirmed working, including
      through a real screen-lock test (the spike that validated this whole
      architecture — see CLAUDE.md).
- [x] **Ladder Filter** (`ladder-processor`) — confirmed working. Hit and
      fixed a real crash + a real silent-failure bug along the way — see
      CLAUDE.md's "real-time worklets" section before touching this one or
      porting a new stateful processor; the lessons there apply generally.

## Shim-built: implemented, parity-tested against superdough's real source, NOT yet device-tested

Each of these has a Jest test (`src/audio/worklets/processors/__tests__/`)
comparing numeric output against superdough's actual, unmodified processor
class — not a reimplementation compared to itself. That proves the DSP math
is right. It does **not** prove the real-time worklet plumbing works
correctly on-device for each one — that's what this checklist is for.

- [ ] **Coarse** (`coarse-processor`) — sample-and-hold rate reduction.
- [ ] **Shape** (`shape-processor`) — waveshaping distortion.
- [ ] **Distort** (`distort-processor`) — 9 waveshaping algorithms
      (scurve/soft/hard/cubic/diode/asym/fold/sinefold/chebyshev), selected
      via `processorOptions.algorithm` — this is the first processor tested
      on-device that uses `processorOptions` at all, worth extra attention.
- [ ] **LFO** (`lfo-processor`) — source-style, no audio input. First
      source-style node tested — confirms `WorkletSourceNode` + the
      auto-`.start()` design actually works. Demo connects its output to a
      `GainNode`'s `.gain` param (modulation), not another node's audio
      input — also the first test of that connection shape.
- [ ] **Envelope** (`envelope-processor`) — source-style, same
      connect-to-AudioParam pattern as LFO, plus the `begin`/`end`/
      `currentTime` lifecycle-gating logic several other deferred
      processors also depend on.
- [ ] **Transient shaper** (`transient-processor`) — effect-style, but
      *no live AudioParams at all* — every setting comes from
      `processorOptions` fixed at construction. Different shape from every
      other processor; worth confirming construction-time config actually
      reaches the worklet correctly.
- [ ] **Pulse Oscillator** (`pulse-oscillator`) — source-style, stateful
      feedback-FM oscillator.
- [ ] **Supersaw Oscillator** (`supersaw-oscillator`) — source-style,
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
- [ ] **Dynamics Compressor** (`compressorNode.ts`'s `DynamicsCompressorNode`)
      — not registered through the `AudioWorkletNode` registry at all; its
      own dedicated class with named `.threshold`/`.ratio`/`.knee`/
      `.attack`/`.release` params, matching how superdough actually
      constructs it (`new DynamicsCompressorNode(ac, {})`, not
      `getWorklet()`). Confirm it doesn't crash *and* that it audibly
      reduces gain on a loud signal (the Jest test only proves the math;
      real-time behavior on real hardware is untested).
- [ ] **Feedback Delay** (`feedbackDelay.ts`'s `FeedbackDelayNode`) —
      **rewritten (2026-09-23), the original design was confirmed broken.**
      It was originally the DelayNode-subclass + graph-cycle trick, matching
      superdough's real `feedbackdelay.mjs` — "should be easy" per the
      original plan. On-device testing found it produced no repeats at all
      (single tap only). Root cause, confirmed by reading
      `node_modules/react-native-audio-api/common/cpp/.../graph/
      HostGraph.hpp`: `addEdge()` rejects **any** graph cycle outright, with
      no special case for one broken by a `DelayNode` (which is what makes
      cyclic graphs spec-legal in real Web Audio). Worse,
      `AudioNodeHostObject.cpp`'s `connect()` JSI binding discards the
      error — `.connect()` "succeeds" from JS with no exception, the edge
      is just silently never added. This is a real, confirmed native
      library limitation, not something fixable from this side — see
      CLAUDE.md for the full finding. `FeedbackDelayNode` now wraps
      `feedbackDelayProcessor.ts`, a from-scratch real-time delay line
      (own circular buffer, feedback mixed in software) with no graph
      cycle at all — same pattern as every other stateful processor here.
      Parity-tested via impulse response (no upstream to compare against,
      since this isn't a port). **Still needs on-device confirmation** —
      the rewrite hasn't been built/run on hardware yet, only the original
      broken version was. The plain native "Delay + Feedback" demo (uses
      raw `DelayNode`+`GainNode` directly, no shim) still hits the same
      graph-cycle limitation and is expected to stay single-tap-only on
      mobile — that's demonstrating the library's own behavior, not
      something this project can fix.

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
