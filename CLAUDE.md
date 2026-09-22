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
filters, gain, delay, convolution, etc.) and does **not** implement the
standard `AudioWorkletNode`/`AudioWorkletProcessor` API, nor
`DynamicsCompressorNode` — confirmed against the library's own published
coverage table (`packages/audiodocs/docs/other/web-audio-api-coverage.mdx` in
their repo).

That coverage gap does **not** mean no real-time in-graph JS processing is
possible, though — see the next section. An earlier version of this doc said
"zero AudioWorklet support" and treated that as settled; it wasn't. Don't
repeat that mistake — check the installed source directly
(`node_modules/react-native-audio-api/src/core/`), not just published docs,
before concluding a capability doesn't exist.

**Confirmed still correctly ruled out**: the library does have an officially
documented C++ extension API (`compatibility/StableAPI.h` +
`EXTENSION_API.md`) for adding entirely new native `AudioNode` subclasses to
its graph, and a sibling package `react-native-audio-worklets` that uses it.
Investigated both in depth — **neither exists in the stable npm release**,
only in an actively-changing nightly dist-tag
(`react-native-audio-api@audio-api-nightly`). Pinning the whole core library
to nightly for this is still rejected: normal dependency, normal upgrade
path, no fragile build step. This is a *different, heavier* mechanism than
the one described next — don't conflate them.

## The chosen architecture: real-time in-graph worklets (revised 2026-09-22)

**This section replaces an earlier "pre-render + replay" plan** (still
described, with its accompanying `.connect()`-interception design problem, in
git history and in
`/home/willie/.claude/plans/rustling-watching-pelican.md` — that plan doc is
now superseded and should not be followed as-is).

The stable npm release actually ships `WorkletNode`, `WorkletProcessingNode`,
and `WorkletSourceNode` (`node_modules/react-native-audio-api/src/core/Worklet*.ts`,
public API `context.createWorkletProcessingNode(callback, 'AudioRuntime')` on
`BaseAudioContext`) — real native `AudioNode` subclasses that run a JS
callback synchronously in-graph via `react-native-worklets` (JSI `runSync`
into a dedicated worklet runtime; traced into
`common/cpp/.../core/utils/worklets/WorkletsRunner.cpp`, a real compiled
mechanism). Because these are genuine `AudioNode`s, `.connect()` works on
them exactly like any other node — the interception problem the old plan was
blocked on simply doesn't apply here.

**Confirmed working on a real device, screen locked** (2026-09-22): a spike
(`src/audio/worklets/liveCrush.ts`, wired into a throwaway `App.tsx` test
screen) runs bitcrush as a real-time `WorkletProcessingNode` and kept playing
audibly after locking the screen — the exact failure mode that killed the
Capacitor version did not reproduce. This was an informal by-ear check, not a
syslog-traced one like the Capacitor diagnosis — good enough to greenlight
the architecture, but if a subtler glitch/dropout issue shows up later under
heavier DSP load, get rigorous about it the same way the Capacitor issue was
diagnosed, don't just trust the ear again.

Mechanism note on *why* this differs from the Capacitor failure: that was
WKWebView throttling `setInterval`/`setTimeout` under a page-visibility
power policy. This is a synchronous JSI call driven directly by the native
audio render chain — there's no page, no timer, nothing for iOS's
page-visibility policy to throttle. Real risk category here is different:
GC pauses or thread contention on the worklet runtime causing audio
glitches/dropouts (the same class of risk any real browser
`AudioWorkletProcessor` has) — not yet stress-tested, only proven not to go
*silent* under lock.

**Live/continuous parameter modulation** (e.g. a filter cutoff swept in real
time) needs one more piece beyond `react-native-worklets` alone: a closure
value captured into a worklet callback is deep-copied (memcpy'd) into the
worklet runtime once, at construction
(`node_modules/react-native-worklets/Common/cpp/worklets/SharedItems/Serializable.cpp`,
`SerializableArrayBuffer`) — not a live link. A JSI `HostObject` reference,
by contrast, crosses by reference (`SerializableHostObject` in the same
file), which is what `react-native-reanimated`'s `makeMutable`/`SharedValue`
is built on. So: add `react-native-reanimated` (now a dependency, added this
session), create a `SharedValue` per live-modulatable param, capture it in
the worklet closure, read `.value` each render block, write `.value = x`
from the JS thread whenever the modulation source changes. `liveCrush.ts` is
the reference implementation of this pattern.

Each worklet-driven synth/effect becomes a plain TypeScript function that
processes one render block at a time, matching superdough's real
`process(inputs, outputs, parameters)` semantics much more closely than the
old pre-render approach did — no more "params fixed at trigger time"
trade-off, live modulation is now a first-class capability, not something
given up.

- `src/audio/dsp/*.ts` — pure-TS ports of superdough's worklet DSP math as
  one-shot renderers (`crush.ts`, `ladder.ts`, `compressor.ts` — see
  "Status"). **These predate the pivot above and are shaped for the
  old pre-render plan** (`DspRenderer = (input, params, sampleRate) =>
  output`, whole-hap-at-once). They still contain correct, attributed DSP
  math worth reusing, but need re-expressing as per-block worklet callbacks
  (see `liveCrush.ts` for the shape) — don't assume they're drop-in for the
  new architecture as-is.
- Traced exactly what superdough needs from the Worklet API
  (`helpers.mjs:getWorklet`) — it's narrow: `new AudioWorkletNode(ac, name,
  config)`, then `.parameters.get(key).value = ...` for each param, nothing
  else exotic (one exception: byte-beat-processor also uses
  `.port.postMessage(...)`, not yet handled). A shim wrapping
  `createWorkletProcessingNode` in that exact shape (backed by
  `SharedValue`s for `.parameters`) would let superdough's own JS source run
  completely unmodified — still the goal, not yet built (see "Status").

Attribution: `crush.ts` ports superdough's `CrushProcessor`, which superdough
itself credits to dktr0's WebDirt (GPLv3) — see the file header for both
license links. `ladder.ts` ports superdough's own `LadderProcessor` (AGPL,
via `@strudel/superdough`). `compressor.ts` is original, not ported from
either. `liveCrush.ts` re-expresses `crush.ts`'s same math as a real-time
worklet — same attribution applies.

## Status (as of this handoff, 2026-09-22)

**Done:**
- Repo scaffolded (`npx create-expo-app`, TypeScript template), `react-native-audio-api@^0.13.5`, `react-native-worklets@0.10.1`, and `react-native-reanimated@4.5.1` installed as normal dependencies with their Expo config plugins (`iosBackgroundMode` defaults to `true` — no manual Info.plist work needed, unlike the Capacitor version; Reanimated's babel plugin is auto-configured by `babel-preset-expo`, no `babel.config.js` needed).
- GitHub repo split: old Capacitor prototype renamed to `wwrinkle/Sound_Walk_capacitor`; this rewrite pushed to a newly-created `wwrinkle/Sound_Walk` (both private). Local `origin` points at the new one.
- `src/audio/dsp/types.ts`, `crush.ts`, `ladder.ts`, `compressor.ts` — one-shot-renderer-shaped DSP ports, written for the now-superseded pre-render plan (see "The chosen architecture" above) — not yet test-verified against the JS originals, and not yet re-expressed as per-block worklet callbacks.
- `src/audio/worklets/liveCrush.ts` — the reference real-time worklet implementation (see above). **Confirmed working through a real screen-lock test on-device.**
- `.github/workflows/ios-sideload-build.yml` + `scripts/{fetch-ipa,fetch-sideloader,sideload-install}.sh` (+ matching `npm run` scripts) — unsigned iOS build via a GitHub Actions macOS runner, signed/installed locally via `Dadoum/Sideloader`'s CLI over USB. No Apple Developer account or EAS needed; this machine is Linux, no local Xcode. Mirrors `Sound_Walk_capacitor/scripts/` exactly. Two gotchas hit and fixed here, worth knowing if this workflow needs touching again: `ls *.xcworkspace` lists the bundle's *contents* (it's a directory) not its own name — use `ls -d`; and the workspace's `xcodebuild -list` schemes array includes shared schemes from individual CocoaPods/Expo-module targets (e.g. `EXConstants`) — don't pick "first non-Pods entry," derive the scheme from the workspace's own name instead.

**Not started:**
- `src/audio/webAudioShim.ts` — the `AudioWorkletNode`-shaped shim wrapping `createWorkletProcessingNode`, so superdough's own `getWorklet()` call site runs unmodified. The `.connect()`-interception problem that blocked this under the old pre-render plan doesn't apply anymore (real `AudioNode`, connects natively) — this should be considerably less of a design problem now, but hasn't been attempted yet.
- Re-expressing `dsp/crush.ts` / `dsp/ladder.ts` / `dsp/compressor.ts` as per-block worklet callbacks (see `liveCrush.ts` for the shape), and porting the remaining 12 processors (`lfo`, `coarse`, `shape`, `distort`, `supersaw-oscillator`, `phase-vocoder`, `pulse-oscillator`, `byte-beat`, `envelope-processor`, `wavetable-oscillator`, `transient`, `generic-processor`) the same way.
- Stress-testing the real-time worklet approach under heavier per-block DSP load (the confirmed spike is bitcrush, about the cheapest possible per-sample math) — `ladder.ts`'s filter is stateful and pricier, a better next test of whether glitches show up under load.
- Test infrastructure: **Jest isn't installed or configured in this project yet.** No `jest.config`, no `jest-expo` preset, no test runner has been run. `npm test` currently does nothing useful.
- `dsp/__tests__/*.test.ts` — parity tests against superdough's actual original processor classes. Not written.
- `__tests__/delaySubclass.test.ts` — verify `class FeedbackDelayNode extends DelayNode` and `BaseAudioContext.prototype.createFeedbackDelay = ...` (tricks superdough's `feedbackdelay.mjs` relies on) actually work against `react-native-audio-api`'s real classes. Not written.
- `src/audio/README.md` — the porting pattern + checklist. Not written.
- `App.tsx` currently holds the throwaway worklet spike UI (Play/Stop, crush +/- buttons), not the default template and not the real app. Revert or repurpose once done testing.
- Building an actual debug app (screens, zone logic, etc.) — still deferred until the compatibility layer is done. Don't start this yet.

## Full plan

The original approved plan (context, architecture rationale, full scope) is
at `/home/willie/.claude/plans/rustling-watching-pelican.md` on this
machine. **Its "pre-render + replay" architecture section is superseded by
the real-time worklet approach above** — read it for background/rationale on
everything else, but don't follow its architecture section as current.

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
