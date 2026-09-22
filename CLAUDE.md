# Sound_Walk (React Native) — Architecture & Context

## What this is

The React Native rewrite of the Soundwalk app — a location-reactive generative
music walk, originally prototyped with Capacitor/WKWebView in the sibling repo
`Sound_Walk_capacitor` (formerly this same repo, renamed; GitHub repo
`wwrinkle/Sound_Walk_capacitor`, this one is `wwrinkle/Sound_Walk`).

## Why the rewrite (read this before touching background-audio code)

The Capacitor version hit a hard platform limit, proven with device syslog
tracing (`pymobiledevice3 syslog live`), not guessed at: **WKWebView throttles
`setInterval`/`setTimeout` almost to zero once the screen is genuinely
locked**, even with correct `UIBackgroundModes: audio`, an active
`AVAudioSession`, and a real continuously-playing keep-alive `<audio>`
element. A 92-second locked-screen test produced exactly one scheduled note
event, then silence until unlock. Strudel's note scheduling is
`setInterval`-driven, so it dies under lock. This is a WebKit page-visibility
power policy, not something fixable from app-level config — confirmed by
watching CoreLocation's native→JS bridge calls keep firing ~1/sec the whole
time (so the JS *engine* wasn't frozen, just its own timers).

React Native runs JS in an embedded Hermes/JSC engine, not a WKWebView page —
no page-visibility timer throttling. `react-native-audio-api` was chosen as
the Web Audio compatibility layer specifically because its render pipeline is
**fully native and JS-independent once running** (confirmed by reading its
source: an `AVAudioSourceNode` render block on iOS calls straight into C++
graph processing on CoreAudio's real-time thread — no JS involved in playback
of already-scheduled audio at all).

## Why the audio engine isn't a drop-in

Strudel's composition engine (`@strudel/*` + `superdough`) is built on the
*real* Web Audio API, including `AudioWorkletNode`/`AudioWorkletProcessor`
for 15 custom DSP synths/effects (`superdough`'s `worklets.mjs`) and
`DynamicsCompressorNode`. `react-native-audio-api` (stable npm release,
`^0.13.5`, intentionally **not** pinned to a nightly — see below) implements
the plain Web Audio node set well (oscillators, sample playback, biquad
filters, gain, delay, convolution, etc.) but has **zero AudioWorklet support**
and no `DynamicsCompressorNode` — confirmed against the library's own
published coverage table
(`packages/audiodocs/docs/other/web-audio-api-coverage.mdx` in their repo).

**Deliberately not used**: the library does have an officially documented C++
extension API (`compatibility/StableAPI.h` + `EXTENSION_API.md`) for adding
real native `AudioNode` subclasses to its graph, and a sibling package
`react-native-audio-worklets` that uses it to run real-time JS DSP via a
second Hermes VM. Investigated both in depth — **neither exists in the
stable npm release**, only in an actively-changing nightly dist-tag
(`react-native-audio-api@audio-api-nightly`). Pinning the whole core library
to nightly for this was explicitly rejected: normal dependency, normal
upgrade path, no fragile build step.

## The chosen architecture: pre-render + replay, not live in-graph processing

Every worklet-driven synth/effect in Strudel triggers per-hap (per note) with
a **known, bounded duration** — `begin`/`end` are fixed at trigger time, this
was never a live-tweaked-forever effect. So instead of a true real-time
in-graph processing node, each worklet-equivalent is a plain TypeScript
function that renders the hap's full duration in one shot:

- `src/audio/dsp/*.ts` — pure-TS ports of superdough's worklet DSP math
  (`crush.ts`, `ladder.ts` done; see "Status" below for the rest), plus
  `compressor.ts` (not a superdough port — `DynamicsCompressorNode` is a
  standard node the library just doesn't implement, so this is an original
  feedforward compressor implementation).
- Traced exactly what superdough needs from the Worklet API
  (`helpers.mjs:getWorklet`) — it's narrow: `new AudioWorkletNode(ac, name,
  config)`, then `.parameters.get(key).value = ...` for each param, nothing
  else exotic (one exception: byte-beat-processor also uses
  `.port.postMessage(...)`, not yet handled). If a shim matches exactly that
  shape, **superdough's own JS source runs completely unmodified — no fork.**

Trade-off accepted: no live-continuously-modulated worklet effects (e.g. a
filter cutoff swept in real time by an external knob). Matches how
superdough actually calls `getWorklet()` today (params set once at
construction), so not a regression for current usage.

Attribution: `crush.ts` ports superdough's `CrushProcessor`, which superdough
itself credits to dktr0's WebDirt (GPLv3) — see the file header for both
license links. `ladder.ts` ports superdough's own `LadderProcessor` (AGPL,
via `@strudel/superdough`). `compressor.ts` is original, not ported from
either.

## Status (as of this handoff)

**Done:**
- Repo scaffolded (`npx create-expo-app`, TypeScript template), `react-native-audio-api@^0.13.5` installed as a normal dependency with its Expo config plugin (`iosBackgroundMode` defaults to `true` — no manual Info.plist work needed, unlike the Capacitor version).
- `src/audio/dsp/types.ts` — shared `DspRenderer` signature: `(input: Float32Array[], params, sampleRate) => Float32Array[]`.
- `src/audio/dsp/crush.ts` — ported, believed correct (not yet test-verified against the JS original — see Next steps).
- `src/audio/dsp/ladder.ts` — ported, same caveat.
- `src/audio/dsp/compressor.ts` — original soft-knee feedforward compressor, stereo-linked detection. Not superdough-derived, so no parity test possible — needs a basic correctness test instead (threshold/ratio/knee behave sanely on synthetic input).

**Not started / blocked on a design decision — read before continuing:**
- `src/audio/webAudioShim.ts` — hit a real architecture snag, deliberately left undesigned rather than guessed at under time pressure. The problem: `react-native-audio-api`'s `AudioNode.connect()` does an unconditional real native-to-native connection (`this.node.connect(destination.node)`, throws if `destination` doesn't look like a real `AudioNode`). That means a real upstream node's `.connect(ourShimNode)` can't be transparently intercepted in plain JS — our shim node needs to either (a) wrap a real passthrough native node as `.node` (but then its output can't be fed into an `OfflineAudioContext` for our DSP, since live and offline contexts can't share nodes — `AudioNode.connect()` throws across contexts), or (b) monkey-patch `AudioNode.prototype.connect` itself (same category of trick superdough's own `feedbackdelay.mjs` already does to `BaseAudioContext.prototype`, so not unprecedented, but needs to be scoped carefully to only affect worklet-adjacent nodes, not the whole graph). Needs a real design pass, not a quick fix.
- `src/audio/offlineRender.ts` — the `OfflineAudioContext`-based render helper the shim will call into. Not written yet; blocked on the above (its exact shape depends on how the shim decides to isolate the per-hap subgraph for offline rendering).
- Test infrastructure: **Jest isn't installed or configured in this project yet.** No `jest.config`, no `jest-expo` preset, no test runner has been run. `npm test` currently does nothing useful.
- `dsp/__tests__/crush.test.ts` / `ladder.test.ts` — parity tests against superdough's actual original processor classes (import `worklets.mjs`, mock the `AudioWorkletProcessor`/`registerProcessor` globals in a Node/Jest environment, compare output numerically). Not written.
- `dsp/__tests__/compressor.test.ts` — basic correctness test (no upstream to compare against). Not written.
- `__tests__/delaySubclass.test.ts` — verify `class FeedbackDelayNode extends DelayNode` and `BaseAudioContext.prototype.createFeedbackDelay = ...` (both tricks superdough's `feedbackdelay.mjs` already relies on) actually work against `react-native-audio-api`'s real classes. Not written, but should be easy — `DelayNode` is a plain ES class, no known blocker, just needs doing.
- `src/audio/README.md` — the porting pattern + checklist of the 12 still-unported processors (`lfo`, `coarse`, `shape`, `distort`, `supersaw-oscillator`, `phase-vocoder`, `pulse-oscillator`, `byte-beat`, `envelope-processor`, `wavetable-oscillator`, `transient`, `generic-processor`). Not written.
- Building an actual debug app (screens, zone logic, etc.) — explicitly deferred by the user until this compatibility layer is done. Don't start this yet.

## Full plan

The original approved plan (context, architecture rationale, full scope) is
at `/home/willie/.claude/plans/rustling-watching-pelican.md` on this
machine — read it before making further architectural decisions here, it has
more detail than this summary.

## Reference material this session used

- `superdough`'s actual worklet source (what everything here is ported
  from/tested against): same package your `Sound_Walk_capacitor` sibling
  project already depends on — `node_modules/.pnpm/superdough@1.3.0/...` in
  that repo has `worklets.mjs`, `helpers.mjs`, `synth.mjs`, `superdough.mjs`.
- `react-native-audio-api` source, for its actual class shapes
  (`node_modules/react-native-audio-api/src/core/*.ts` in *this* repo) —
  `AudioNode.ts`, `BaseAudioContext.ts`, `DelayNode.ts`,
  `AudioBufferSourceNode.ts`, `OfflineAudioContext.ts`, `AudioBuffer.ts` were
  all read directly this session; their exact shapes are what the shim design
  problem above is based on, not guesswork.
- Upstream repo for anything not covered above:
  `github.com/software-mansion/react-native-audio-api` (MIT).

---

@AGENTS.md
