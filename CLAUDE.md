# Sound_Walk (React Native) — Architecture & Context

**For the current architecture, read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first.** This file is the
chronological debugging log behind it; some sections describe code that has since moved into the
`rn-web-audio-compat` and `rn-strudel` libraries.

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

## Real-time worklets: an uncaught exception crashes the whole app, silently

**Read this before touching `src/audio/worklets/` — it's the sharpest edge in
the real-time worklet architecture and it's easy to reintroduce by accident.**

`WorkletProcessingNode`'s real-time per-block call goes through
`react-native-audio-api`'s `WorkletsRunner::executeOnRuntimeUnsafe` (C++,
`common/cpp/.../core/utils/worklets/WorkletsRunner.cpp`) — the *unguarded*
call path, with no JS error reporting at all. If the JS callback throws, the
exception propagates uncaught straight through
`WorkletProcessingNode::processNode` into `std::terminate()` → `abort()` →
**SIGABRT, the entire app dies instantly, on the real-time audio thread
(`AURemoteIO::IOThread`), with zero console output and nothing in the
device's live syslog.** Diagnosed this session by pulling the actual crash
report off-device (`pymobiledevice3 crash pull . -m "SoundWalk.*"`) and
reading its native call stack — the JS error's own message never reached
any log, only the native frames leading to `abort()` did.

**Two iterations so far, both from the same underlying cause: `process`
referencing something outside its own function body that the worklet babel
transform doesn't carry across the runtime boundary correctly.**

**Iteration 1 — the crash itself.** An earlier version of `crushProcessor.ts`/
`ladderProcessor.ts` had each module return its per-block function from a
factory (`createProcessBlock()`), closing over its own per-instance state
(ladder's filter stages). crush (stateless) worked; ladder (stateful)
crashed the app the first time its button was pressed in the demo app.
**Fix**: `WorkletProcessorModule` (`src/audio/worklets/types.ts`) now
threads state through explicitly — `createState()` returns per-node state
once (JS thread, setup time, not itself a worklet), and `process(state,
input, output, params, framesToProcess, sampleRate)` is always a plain,
already-existing module-level function with no per-node closure of its own.
`webAudioShim.ts`'s constructor also now wraps every `process()` call in
`try/catch`, unconditionally — regardless of root cause, an uncaught
exception on this call path is catastrophic enough that guarding against it
isn't optional. On catch, the block is silenced (output zeroed) rather than
propagating.

**Iteration 2 — no more crash, but also no sound.** That fix removed the
crash (confirmed on-device), but ladder's button then produced silence —
meaning `process` was *still* throwing every block, just getting caught and
silenced now instead of taking the app down. Re-examined `ladderProcessor.ts`
and found the real difference from `crushProcessor.ts`: crush's `process`
only ever references `Math.*` (true globals) and its own
arguments/locals — nothing else. Ladder's `process` referenced `TWO_PI`,
`fastTanh`, `clamp`, and `makeStage` as *separate module-level bindings*
defined elsewhere in the same file. The worklet babel transform operates on
one function's own AST; a reference to a sibling top-level `const`/function
in the same module is a fundamentally different kind of "free variable" than
a value closed over from an *enclosing* scope (which is the well-supported,
confirmed-working case — see the SharedValue/params handling in
`webAudioShim.ts`) or a true global like `Math`. **Fix**: made `process`
fully self-contained — `fastTanh` is now declared *inside* `process`'s own
body (a nested function, part of the same AST subtree, not a separate
top-level binding), `TWO_PI` and `clamp` are inlined as local expressions.
Same pattern crush already had, now applied consistently.

**CONFIRMED FIXED, on-device (2026-09-22).** Iteration 2's fix (self-contained
`process`) was actually correct — but the *diagnostic method* used to check
it wasn't reliable, and cost an extra round of confusion worth recording so
it doesn't happen again:

After iteration 2 shipped, the report was "no audible sound" from ladder.
That got misread as "still throwing, caught and silenced" without
confirming it. A "make the catch block buzz instead of silence" diagnostic
was added to make throwing audible — but a resonant Moog-style ladder
filter *legitimately sounds buzzy*, so "I hear a low buzzy tone" from
ladder's actual button was indistinguishable from "the error-buzz is
playing." Two isolating test processors (3-params-no-state,
1-param-growing-state) were built to narrow it down further, and *those
also* produced ambiguous "clear low tone" reports — which, in hindsight,
was just their correctly-computed plain oscillator passthrough (entirely
expected, not evidence of anything broken).

**The actual resolving test**: temporarily deleted the try/catch entirely
for one build. Crash vs. no-crash can't be confused with anything. It
didn't crash, everything played cleanly — proving iteration 2's fix had
been correct all along; the ambiguity was in the *measurement*, not the
code. Try/catch was restored immediately after (it's permanently needed
regardless of this specific bug) and the two isolating test processors were
removed from `App.tsx`.

**Lesson for next time a worklet bug needs on-device diagnosis**: don't
infer "still throwing" from a vague audio description (buzzy/harsh/clean
are all things a *working* audio effect can legitimately sound like).
Either get an unambiguous binary signal (crash vs. no-crash, by temporarily
removing error handling) or get real data (a debug counter surfaced in the
UI, not just changing what plays through the speaker).

**Update (2026-09-22, later the same day)**: 8 more processors ported this
way (coarse, shape, distort, lfo, envelope, transient, pulse-oscillator,
supersaw-oscillator) plus a dedicated `DynamicsCompressorNode` and the
`feedbackDelay.ts` subclass trick — all self-contained per the rule above,
all parity-tested against superdough's real source, **none yet
device-tested** (only crush/ladder have actually run on real hardware so
far). See `src/audio/README.md` for the per-item checklist — that file is
now the actual source of truth for what's confirmed vs. not, this section
is history.

**Update (2026-09-24)**: on-device testing found this rule *was* actually
violated twice, missed during the batch port above — `pulseOscillatorProcessor.ts`
and `supersawOscillatorProcessor.ts` both declared
`applySemitoneDetuneToFrequency` as a sibling module-level `const` and
referenced it from inside `process()`, instead of nesting it like every
other helper in those files. Symptom was total silence (no crash, no
error — same silent-catch failure mode as ladder's original iteration 2),
found only once actually run on hardware; the Jest parity tests didn't
catch it because they call `process()` directly as a plain function,
outside the worklet runtime, where a sibling top-level reference resolves
just fine. **Lesson**: this specific bug class can't be caught by parity
tests alone — when adding a new processor, explicitly grep it for any
reference inside `process()` to a `const`/`function` declared outside
that function's own body (module-level helpers used only from
`createState()`, which runs on the JS thread and isn't itself a worklet,
are fine).

## The native graph rejects cycles — feedback loops need a worklet, not `.connect()` tricks

**Read this before wiring up any effect that feeds its own output back into
itself (delay, comb filter, some reverb designs) — real Web Audio allows
this via a literal graph cycle broken by a `DelayNode`; react-native-audio-api
does not, silently.**

Confirmed on-device (2026-09-23): the mobile "Delay + Feedback" demo (plain
`DelayNode` + `GainNode`, `delay.connect(feedback); feedback.connect(delay)`)
played the first delayed tap but never repeated — no echoes at all, no
error, no crash. The identical graph in `web-demo` (real browser Web Audio)
works exactly as expected, repeats and all.

Root cause, found by reading the installed native source directly (same
standard this file has always held to — see "Why the audio engine isn't a
drop-in" above):
`node_modules/react-native-audio-api/common/cpp/audioapi/core/utils/graph/HostGraph.hpp`'s
`addEdge()` does a flat DFS reachability check and rejects **any** cycle —
`return Res::Err(ResultError::CYCLE_DETECTED);` — with no special case for
one broken by a `DelayNode`. That's the difference from a real Web Audio
implementation: the spec allows cyclic graphs specifically because a delay
in the loop guarantees at least one render quantum of latency, so there's
no same-block ordering problem — this library's graph layer doesn't encode
that exception at all, it just refuses the edge outright.

**It's silent, not an error you can catch.** The JSI binding that exposes
`.connect()` to JS —
`common/cpp/audioapi/HostObjects/AudioNodeHostObject.cpp`'s
`JSI_HOST_FUNCTION_IMPL(AudioNodeHostObject, connect)` — calls
`node_->connect(...)` and discards the returned `Res` entirely. `.connect()`
returns `undefined` and throws nothing whether the edge was actually added
or not. There is no way to detect this from JS short of noticing the audio
doesn't do what you expected.

**Fix**: don't build feedback loops as native graph cycles on this library.
Write the whole effect as a single stateful real-time worklet instead — own
circular buffer, feedback mixed in software inside one `process()` call, no
`.connect()`-based cycle anywhere. `src/audio/worklets/processors/
feedbackDelayProcessor.ts` is the reference implementation (replaced an
earlier `feedbackDelay.ts` that used the cycle trick and turned out to be
silently non-functional on-device). This is the same "keep it inside one
self-contained `process()`" discipline the crash section above already
established, applied to a different failure mode (silent no-op instead of
`abort()`).

**Practical implication for Strudel integration later**: any superdough
effect that relies on a literal graph cycle for feedback (delay-style
effects are the obvious case, worth auditing others too) will need this
same treatment — a worklet re-expression, not a direct port — before it'll
actually work on-device, even though the unmodified source would run
without any JS-visible error at all.

**Call this out clearly, since it's easy to assume "native" means
"correct":** the plain native `DelayNode`+`GainNode` graph-cycle approach
— what `App.tsx`'s "Delay + Feedback" demo exists to demonstrate, and what
superdough's own real `feedbackdelay.mjs` does — is **permanently** broken
for repeats on `react-native-audio-api`, not broken-for-now or
demo-specific. It is not a fallback or an alternative implementation
choice on mobile; it's a dead end there. `src/audio/worklets/
feedbackDelay.ts`'s `FeedbackDelayNode` (the worklet-based rewrite) is the
one actually meant to be used going forward, and per the install-order
note below, it's designed to **overwrite** superdough's own broken version
at `BaseAudioContext.prototype.createFeedbackDelay` once
`installFeedbackDelay()` runs — so superdough's own unmodified delay code
will transparently end up calling our version instead of its own, not
the other way around. Keep the native demo around for contrast/education
(and because `web-demo`'s identically-shaped version is the correct,
working reference on that platform), but never treat it as something to
wire real delay usage through on mobile.

## No tail-time: a node's downstream chain stops being scheduled once its upstream source stops

**A second, independent finding from the same feedback-delay investigation,
confirmed 2026-09-24 with real device logs — read this before building any
effect that needs to keep producing sound after its input goes silent
(delay, reverb, release tails, anything with "ring out" behavior).**

Even after `feedbackDelayProcessor.ts` was rewritten to use its own
circular buffer (no graph cycle, see the section above), the demo still
produced no audible echoes — first a single barely-there blip, then, once
the demo's delay time was lengthened slightly, total silence. The `[FBDELAY]`
console diagnostics (`App.tsx`'s temporary logging, `feedbackDelay.ts`'s
debug `SharedValue`s, read live over USB via `pymobiledevice3 syslog
live --process-name SoundWalk`) showed the actual cause:

```
calls=76 ... writeIndex=9728 ...   (frozen — identical on every single run)
```

`76 × 128 samples = 9728 samples ≈ 0.203s at 48kHz` — almost exactly the
demo's `osc.stop(context.currentTime + 0.2)` time. **The worklet's
`process()` callback simply stops being invoked shortly after the
oscillator feeding it stops**, regardless of the delay line's own internal
state or how much decaying content it still has queued in its buffer.
There is no return-value convention (like real `AudioWorkletProcessor
.process()`'s `return true`/`false`) or any other mechanism to tell
react-native-audio-api "keep calling me, I still have output coming" —
once every upstream source in a subgraph has stopped, the engine appears
to just stop scheduling everything downstream of it.

This retroactively explains every earlier reading in this debugging
session: at `delayTime=0.2s` (9600 samples), the delay length just barely
fit inside the 9728-sample window before cutoff — one echo, landing right
at the edge, perceived as "a very short attack, too short to
characterize." At `delayTime=0.25s` (12000 samples), the delay is *longer*
than the node's entire scheduled lifetime — the first echo could
mathematically never occur. Total silence. Neither was a bug in the delay
math (which the Jest impulse-response tests already proved correct) or in
the buffer-allocation fix from the previous iteration — both of those were
real, necessary fixes, just not sufficient on their own.

**Workaround**: keep *something* upstream actively scheduled (not
`.stop()`'d) for at least as long as the effect's tail needs to ring out.
The demo's click oscillator is already inaudible after its envelope's
0.15s decay — extending `osc.stop()` to run for the full demo duration
costs nothing audibly, it just keeps the engine's scheduler from
considering the subgraph "finished." Both `App.tsx` demos that route
through a delay (`delay-echo`, `feedback-delay`) now do this.

**CONFIRMED FIXED, on-device (2026-09-24).** With the oscillator kept
scheduled, `feedback-delay` now produces a full decaying repeat train,
matching `web-demo`'s real Web Audio reference (same params: `wet=1.0,
delay=0.22s, feedback=0.45`) closely enough to be indistinguishable by
ear. The earlier "coarser"-sounding report during debugging was just
`feedback-delay`'s params being temporarily cranked (`feedback=0.75,
delay=0.25s`) for an unmissable test signal, not a real quality
difference — once both demos use the same numbers, they sound the same.
The temporary `[FBDELAY]` console/SharedValue diagnostics have been
removed from `feedbackDelay.ts`/`App.tsx` now that the cause is known;
this section stays as the permanent record of the finding.

This is a real, load-bearing react-native-audio-api limitation, not
something fixable from application code beyond the workaround above — the
same category of finding as the graph-cycle rejection, and worth checking
for whenever building anything with a decay/release tail: a `GainNode`'s
`exponentialRampToValueAtTime` release, a reverb, a compressor's release
curve interacting with a stopped source, etc. If a future effect's tail
gets cut short unexpectedly, check this before assuming the effect's own
math is wrong.

## LiveAudioParam needed real automation methods, not just `.value`

**Confirmed by reading superdough's actual source, not guessed at.**
`helpers.mjs`'s `getParamADSR` — the helper superdough uses for e.g. the
ladder filter's cutoff envelope — calls `.setValueAtTime()` and
`.exponentialRampToValueAtTime()`/`.linearRampToValueAtTime()` directly on
`filter.parameters.get('frequency')`. `nodePools.mjs` calls
`.cancelScheduledValues()` on every param it finds when releasing a pooled
node back to the pool. Before 2026-09-24, `LiveAudioParam`
(`src/audio/worklets/liveAudioParam.ts`) only had a plain `.value` getter/
setter — any of those calls would have thrown immediately. This wasn't a
hypothetical: it's exactly how a Strudel pattern using a filter-cutoff
envelope (a very common pattern) would actually call into our shim.

**Fix**: `LiveAudioParam` now supports `setValueAtTime`/
`linearRampToValueAtTime`/`exponentialRampToValueAtTime`/
`cancelScheduledValues`, backed by a second `SharedValue<string>` holding a
JSON-encoded event schedule (parsed via `JSON.parse` inside the worklet —
confirmed safe there already, via the `.port` mailbox mechanism supersaw
uses). `computeAutomatedValue()` (`liveAudioParam.ts`) resolves the
schedule to a single number once per render block, given `currentTime`
(already available inside every worklet callback). This is a **k-rate
approximation, not sample-accurate a-rate automation** — correct enough
for envelope-speed changes like `getParamADSR`'s attack/decay/release
curves (spanning many blocks), not for fast modulation happening within a
single block. Wired into all three call sites that construct
`LiveAudioParam`s: `webAudioShim.ts` (both source/effect branches),
`compressorNode.ts`, `feedbackDelay.ts` — same "local re-bind an imported
function before referencing it inside a worklet callback" pattern already
established for `process()` itself, applied to `computeAutomatedValue` too
(see the crash section above for why the top-level export name can't be
referenced directly from inside the worklet).

**CONFIRMED CRASH, found and fixed on-device (2026-09-24), same day as the
above design.** First on-device test: every button after "Sample
Playback" crashed the whole app *except* Transient Shaper. Root cause —
`computeAutomatedValue` is an ordinary function with no `'worklet'`
directive of its own, but it's called from *inside* an already-
worklet-tagged callback (via the local-rebind capture pattern, same
mechanism `process` uses). `process` has always worked with this exact
capture pattern because every processor's `process` function carries its
own `'worklet'` directive at its definition site
(`processors/*.ts`) — that directive is what makes the Reanimated/
Worklets Babel plugin transform it into something properly serializable
across the runtime boundary. A captured function *value* apparently needs
that same treatment to be callable once it's on the other side, not just
correct closure capture — being "just a value" (like a number or a
`SharedValue`) isn't sufficient for something that's itself a function.
`computeAutomatedValue` never got that treatment, so calling it crashed —
and because the call sat **outside** the existing try/catch, it was fully
unguarded, straight into `std::terminate()` (same mechanism as the
original ladder crash). Transient Shaper survived by accident: it's the
only processor with zero parameters, so the loop that calls
`computeAutomatedValue` never executes for it at all.

**Fix, two parts**: (1) added `'worklet'` to `computeAutomatedValue`'s own
definition, matching `process`. (2) Widened every try/catch around a
worklet callback body (`webAudioShim.ts`'s two branches,
`compressorNode.ts`, `feedbackDelay.ts`) to wrap the *entire* callback,
including the params-computation loop — previously only `process()` itself
was guarded, which is exactly what let this specific exception through
unguarded. **General lesson, worth remembering for any future helper
function meant to be called from inside a worklet**: it needs its own
`'worklet'` directive, not just self-contained code and a safe capture
pattern — both are necessary, neither alone is sufficient.

**Second bug, same day, once the crash was out of the way**: with the
crash fixed, "Ladder Filter Envelope" ran without erroring but produced
no sound at all. `[LADDERENV]` device logs showed the schedule containing
only the *last* of the three scheduled events
(`cutoff.setValueAtTime(200, t0)`, then two
`.exponentialRampToValueAtTime(...)` calls) from the very first worklet
block — as if each call had overwritten the previous one instead of
appending to it. Root cause: `LiveAudioParam`'s original implementation
read the schedule back from its own `SharedValue<string>`
(`this.schedule.value`) on every call — a read-modify-write. Three such
calls in one synchronous JS-thread burst (exactly how `getParamADSR`
calls them) resulted in each read seeing stale data, as if the previous
same-tick write hadn't landed — even though the final write clearly does
land eventually (it was the one event that survived). Not fully
root-caused (Reanimated `SharedValue` read-after-write semantics within a
single synchronous burst is the leading suspect, unconfirmed), but the
fix is robust regardless of the exact mechanism: `LiveAudioParam` now
keeps `events` as a plain JS array (the real source of truth, JS-thread-
only, never touched by a worklet), and treats `schedule` (the
`SharedValue<string>`) as **write-only** from the JS thread's side —
published after every mutation for the worklet to read, never read back
by the JS thread itself. **Lesson for any future code that uses a
SharedValue to accumulate state across multiple JS-thread calls**: don't
round-trip your own writes through it as a read-modify-write; keep the
authoritative copy as a plain local value and use the SharedValue purely
as a one-way publish channel. Not yet re-confirmed on-device as of this
writing. See `src/audio/README.md`'s "Ladder Filter Envelope" entry.

**A related gap found but NOT fixed this pass, flagged for later**:
`nodePools.mjs`'s `getParams(node)` finds a node's automatable params two
ways — walking a `.parameters` Map (fine, our `AudioWorkletNode` shim has
one) *and* walking the node's own properties for anything
`instanceof AudioParam` (real Web Audio's own class). `LiveAudioParam` is
a distinct class, not a subclass of the real `AudioParam` — so named-param
nodes with no `.parameters` Map (`compressorNode.ts`'s
`DynamicsCompressorNode`, `feedbackDelay.ts`'s `FeedbackDelayNode` —
matching how the real Web Audio versions of these also have no
`.parameters` Map, only named properties) would be **invisible** to
`getParams()`, meaning `cancelScheduledValues` wouldn't get called on them
during pool release. Worst case: stale scheduled automation lingers
audibly on a reused pooled node. Not urgent (pooling itself isn't wired up
yet), but worth fixing before real node pooling is exercised — likely
needs either making `LiveAudioParam` pass an `instanceof AudioParam`
check somehow (unclear if `react-native-audio-api`'s real `AudioParam`
class is even subclassable) or giving these two node classes their own
`.parameters`-Map-shaped accessor so the Map-walking branch finds them
instead.

**Also unverified**: `nodePools.mjs` uses `WeakRef` (`pool.push(new
WeakRef(node))`) — this runs on the JS thread, not inside a worklet, so
it's a much lower-risk category than the worklet self-containment issues
elsewhere in this doc, but whether Hermes on this project's RN/Expo
version actually supports `WeakRef`/`FinalizationRegistry` hasn't been
checked. Worth a quick confirmation before real pooling is wired up.

## Real Strudel integration: first attempt, both platforms (2026-09-24)

**Package landscape** (confirmed via `npm view`/`npm pack`, not guessed):
`@strudel/core` (pattern engine), `@strudel/mini` (mini-notation parser for
bare strings like `"bd sn"`), `@strudel/webaudio` ("a thin binding to
superdough" per its own README — the layer that actually schedules haps
and calls into superdough). Minimal wiring is exactly what
`@strudel/webaudio`'s README shows:
```js
import { repl, note } from "@strudel/core";
import { initAudioOnFirstClick, getAudioContext, webaudioOutput } from "@strudel/webaudio";
const { scheduler } = repl({ defaultOutput: webaudioOutput, getTime: () => ctx.currentTime });
scheduler.setPattern(pattern); scheduler.start();
```

**`supradough` is a red herring for this integration, but worth knowing
about.** It's a from-scratch, architecturally different rewrite of
superdough — one single monolithic `AudioWorkletProcessor`
(`dough-processor`) running an entire internal JS synthesis engine
(`Dough`, ~1100 lines), driven by `.port.postMessage({spawn: ...})`
instead of composing many Web Audio nodes per sound. `@strudel/webaudio`
depends on both packages and does reference supradough
(`registerWorklet(workletUrl)` at module top level), but tracing the
actual code confirmed this is exclusively for a separate, niche, opt-in
live-coding feature (`dough()` — type raw DSP code, it gets dynamically
compiled via `new Function`/`audioWorklet.addModule(dataURL)`, and relies
on literal browser `window.postMessage`). Normal patterns
(`s(...)`/`note(...).s(...)`, all the standard effects) go through
`superdoughTrigger`/`superdough()` — the classic per-effect-worklet path,
i.e. exactly what this whole project has been building. `dough()` can be
deferred alongside byte-beat/generic-processor (same dynamic-eval
blocker anyway, and it needs real browser `window`, which doesn't exist
in RN).

**Web validated first** (`web-demo/src/strudelTest.ts`, real unmodified
packages, real browser, no RN shim involved) — deliberately isolates "is
our usage correct" from "does the RN shim integration work." One real bug
found this way: `.s("sawtooth")` (and every basic waveform name) throws
`sound sawtooth not found! Is it loaded?` unless `registerSynthSounds()`
(exported from `superdough`) is called first — the README's own minimal
example omits this step. Confirmed working after adding it: a real
`note("c3 eb3 g3 c4").s("sawtooth").cutoff(800)` pattern, scheduled and
played by real, unmodified Strudel + superdough.

**React Native needs several things the browser gives for free** — all
found by reading superdough's actual source before writing any RN
integration code, avoiding a wasted build cycle:
- `initAudioOnFirstClick()` (what the README recommends) calls
  `document.addEventListener(...)` directly — a literal DOM API, doesn't
  exist in RN. Bypassed entirely; call `initAudio(options)` directly from
  a real button press instead (same "needs a user gesture" requirement,
  satisfied differently).
- `initAudio()` itself has `if (typeof window === 'undefined') return;`
  — silently skips its *entire* setup (including loading worklets), no
  error at all, since `window` doesn't exist in RN by default. Polyfilled
  defensively: `globalThis.window = globalThis` before calling it.
- That same function's resume-on-start logic evaluates `(!audioCtx)
  instanceof OfflineAudioContext` — always `false` (likely an upstream
  bug, `!audioCtx` is a boolean; not ours to fix), but evaluating the
  expression at all requires `OfflineAudioContext` to be a *resolvable
  global*, which it isn't in RN by default even though
  `react-native-audio-api` exports it as a named export. Polyfilled:
  `globalThis.OfflineAudioContext = OfflineAudioContext` (from
  `react-native-audio-api`) before calling `initAudio()`.
- `getAudioContext()`/`setAudioContext()` (`superdough/audioContext.mjs`)
  give a clean injection point: call `setAudioContext(ourContext)` before
  anything else needs one, so superdough never tries `new
  AudioContext()` itself (which would resolve to whatever the real global
  `AudioContext` is, not our shimmed one).
- Confirmed nothing in superdough references `AudioWorkletNode`/
  `audioWorklet` at module-import time — `registerWorklet(url)` just
  pushes the URL into an array; the actual `audioWorklet.addModule()`
  call only happens lazily inside `loadWorklets()`, itself only reachable
  from `initAudio()`. So `installWebAudioShim()` just needs to run before
  the first real pattern trigger, not before any import resolves — the
  install-order concern is real (see `installFeedbackDelay()`'s note
  above) but less strict than initially feared for this specific call.

All of this is implemented in `src/audio/strudelSetup.ts`
(`toggleStrudelProofOfLife()`), wired into `App.tsx` as a standalone
footer button (doesn't fit the existing `Demo[]`/fresh-context-per-press
shape, same reasoning as `web-demo`'s separate `strudelTest.ts`).

**CONFIRMED CRASH, on-device (2026-09-24): a local Metro bundle export
proves module *resolution* works, it does not prove top-level module code
*executes* without error — this bit us immediately.** First real device
build: app opened to a blank white screen, nothing rendered at all.
`pymobiledevice3 syslog live` showed the real cause instantly:
`ReferenceError: Property 'document' doesn't exist`, thrown during
`[runtime not ready]` — i.e. while the JS bundle's top-level module code
was still evaluating, before React had even mounted anything.

Root cause: the window/`OfflineAudioContext` polyfills from the section
above were originally written *inline in `strudelSetup.ts`, after the
`@strudel/core` import*. That's too late — ES module imports fully
evaluate (including everything *they* import, transitively) before the
importing module's own top-level statements run, regardless of where
those statements are textually positioned in the file. By the time the
polyfill lines would have executed, `@strudel/core` had already been
fully evaluated — including `signal.mjs`'s own top-level code:
```js
if (typeof window !== 'undefined') {
  document.addEventListener('mousemove', (e) => { ... document.body.clientHeight ... });
}
```
This is safe in a real browser (`window` and `document` always coexist
there). `typeof window !== 'undefined'` was *already true* in this RN
environment even before our own polyfill ran — something else earlier in
the dependency graph apparently already sets `global.window`, independent
of us — so the guard passed, and the bare `document.addEventListener(...)`
call right after it threw, since nothing provides `document` at all.

**Fix**: moved all polyfills into `src/audio/rnGlobalPolyfills.ts`, a
side-effect-only leaf module with no imports of its own, and made it the
literal first import in `strudelSetup.ts` — the only reliable way to
guarantee a polyfill runs before a *different* package's top-level code,
since sibling import statements in one file evaluate in the order
they're written. **Also swept every `@strudel/core`/`@strudel/mini`/
`@strudel/webaudio`/`@strudel/draw`/`superdough` file actually reachable
from this import chain for the same class of bug** (a `typeof window`/
`typeof document` guard now passing thanks to our own polyfills, exposing
a previously-dormant browser-API call) — found one more this way, in
`superdough/dspworklet.mjs` (re-exported through superdough's own barrel,
so evaluated on *any* `import ... from 'superdough'` regardless of which
named exports are actually used): a top-level `window.addEventListener
('message', ...)` for the `dough()` feature we're not using.
`addEventListener`/`removeEventListener`/`postMessage` are now stubbed as
no-ops too. Everything else found by the sweep (`@strudel/core/util.mjs`'s
`getCurrentKeyboardState()`, `logger.mjs`'s `CustomEvent`-gated dispatch,
the whole `@strudel/draw` visualization chain) is either function-scoped
and unreached by our minimal pattern, or already safely short-circuits.

**General lesson**: for any package with browser-environment assumptions,
`typeof window !== 'undefined'` and `typeof document !== 'undefined'`
guards are not independent — polyfilling one can silently make a
previously-dead code path live elsewhere in the dependency tree. When
polyfilling one browser global to satisfy one specific check, proactively
grep the *whole* reachable import graph for other guards on the same
global before assuming the fix is complete, rather than discovering them
one crash at a time.

**Update: app opened without crashing, but the Strudel button produced no
sound.** `pymobiledevice3 syslog live` showed `initAudio()` completing
successfully this time (`[superdough] AudioWorklets loaded` /
`[superdough] ready` both logged — every fix above worked) — but then,
immediately after, `TypeError: undefined cannot be used as a constructor`,
caught by our own error handler before `scheduler` ever got assigned
(confirmed by the setup re-running from scratch on every subsequent
press, since `scheduler` stayed `null`).

Traced to `@strudel/core/repl.mjs`'s very first line:
`const kabel = new SalatRepl({ localScope: true });`, where `SalatRepl`
comes from `@kabelsalat/web` — a transitive dependency of `@strudel/core`
(the `@kabelsalat` synthesis system, previously flagged as out of scope
for `generic-processor`, but it turns out `@strudel/core` depends on it
unconditionally just to construct `repl()`, whether or not any pattern
ever uses it). **This is a genuine upstream packaging bug in
`@kabelsalat/web`, not anything in our code**: its `package.json` sets
`"main": "dist/index.js"`, but that file is a browser-global UMD script
(`var kabelsalat = (function(exports){ ...; return exports; })({});`) —
it never touches `module.exports` at all, so under any real CommonJS/ESM
module system (Metro included) the named import `SalatRepl` silently
resolves to `undefined`. The package's `"module"` field
(`dist/index.mjs`) *is* a real ESM build with a genuine
`export { ..., SalatRepl, ... }` — but Metro doesn't consult the
`"module"` field by default, only `"main"`.

**Fix**: patched `@kabelsalat/web`'s `package.json` to point `"main"` at
`dist/index.mjs` instead, via `patch-package` (`patches/
@kabelsalat+web+0.4.1.patch`, applied through a `postinstall` script —
survives `npm ci`/`npm install`, including in CI). Chose this over
reconfiguring Metro's global `resolver.mainFields` to prefer `"module"`
project-wide — that would be a much larger blast-radius change (affects
every package's resolution, not just this one) for a problem that's
isolated to a single misconfigured package. Verified the patch applies
correctly from a clean `node_modules/@kabelsalat` reinstall, and that the
`.mjs` file is genuinely self-contained (no further bare-specifier
imports of its own to worry about, per checking its contents directly).

**Update: `SalatRepl` fix confirmed working on-device.** `pymobiledevice3
syslog` showed `[cyclist] start`/`[cyclist] stop` toggling correctly on
each button press — the scheduler itself (`@strudel/core`'s
`Cyclist`/`NeoCyclist`, `repl()`) now works. Confirms the earlier
architecture read was right: timing/scheduling is entirely
`@strudel/core`'s job, superdough only ever renders one already-scheduled
event at a time.

**Next blocker, found the same way: `[getTrigger] error: Property
'ChannelMergerNode' doesn't exist`, on every scheduler start.** This one
is a genuine, permanent gap in `react-native-audio-api` itself — not a
polyfill-ordering bug like the last two. Traced to
`superdough/superdoughoutput.mjs`'s `SuperdoughOutput` class: the
*default* output routing used for every sound (not an opt-in feature)
unconditionally builds a `new ChannelMergerNode(...)` in its constructor
and a `new ChannelSplitterNode(...)` per voice. Confirmed
`react-native-audio-api` has neither — absent from its full export list
and from `BaseAudioContext` (no `createChannelMerger`/
`createChannelSplitter` either), same category of missing coverage as
`AudioWorkletNode`/`DynamicsCompressorNode` were before this project
built shims for those.

**Fix: a deliberately narrow shim, not a general implementation** — see
`src/audio/worklets/channelRoutingNodes.ts` and `src/audio/README.md`'s
entry for the full reasoning. Key findings: (1) a spec-accurate
implementation (real per-channel-index routing) isn't buildable as a thin
wrapper here at all, since `react-native-audio-api`'s own
`AudioNode.connect()` runtime implementation only ever reads its first
argument — confirmed by reading the actual code, not just its TS
signature — so the 3-argument `connect(dest, output, input)` overload
real `ChannelSplitterNode` usage depends on has nothing to attach to.
(2) For this project's only real case (single stereo destination, no
multi-channel "orbit" routing), superdough's actual channel-index
arithmetic reduces to a pure identity pass-through — so both shims are
just thin `GainNode` subclasses, and multiple `.connect()` calls between
the same pair (which `SuperdoughOutput`'s default routing does, once per
channel index) don't double-sum the signal, because `react-native-audio-
api`'s own native graph already rejects duplicate edges between the same
node pair (see "The native graph rejects cycles" above) — the JSI binding
silently drops the error either way, so the second call is just a no-op,
matching real Web Audio's own idempotent-connect behavior. (3) Both
classes are constructed via bare `new ChannelMergerNode(...)`/
`new ChannelSplitterNode(...)` in superdough's source, not through the
context instance — so like `OfflineAudioContext`, they're wired in as
global polyfills in `rnGlobalPolyfills.ts`, not through
`installWebAudioShim()`.

**Multi-channel "orbit" routing is out of scope permanently, not
deferred** — discussed directly and agreed: a mobile app's output path
(device speaker, headphones, Bluetooth/A2DP) is invariably stereo, so
there's no physical destination for extra orbit channels to route to at
all. Unlike the unported processors (wavetable/byte-beat/generic/
phase-vocoder), this isn't waiting for a future pass.

**Update: `ChannelMergerNode` fix confirmed working — got past it to a new
error, `Property 'GainNode' doesn't exist`, same class of bug again.**
This time, instead of fixing it and waiting for the next one-at-a-time,
swept every reachable superdough file (`superdough.mjs`, `helpers.mjs`,
`synth.mjs`, `sampler.mjs`, `modulators.mjs`, `superdoughoutput.mjs`,
`audioContext.mjs`, `wavetable.mjs`, `zzfx.mjs`, `logger.mjs`,
`dspworklet.mjs`) for every bare `new SomeCapitalizedName(...)` call in
one pass. Found the complete remaining set: `GainNode`,
`ConstantSourceNode`, `StereoPannerNode`, `WaveShaperNode` (all real
`react-native-audio-api` exports, just never global) and
`DynamicsCompressorNode` (our own shim — `react-native-audio-api` has no
compressor node at all). All five now polyfilled in
`rnGlobalPolyfills.ts`, via a small shared `setGlobalIfMissing()` helper
(enough repetition by this point that it was clearer than yet another
three-line `if`). Deliberately did **not** polyfill `AudioContext`
itself — `audioContext.mjs`'s `getAudioContext()`/`setAudioContext()`
only fall back to constructing one if nothing was injected first, and
`strudelSetup.ts` always calls `setAudioContext(ourContext)` before
anything else runs, so that fallback path should never execute (and
hasn't — no `AudioContext` error has shown up despite context-dependent
code clearly running).

`feedbackdelay.mjs`/`vowel.mjs` (superdough's own `class FeedbackDelayNode
extends DelayNode`/`class VowelNode extends GainNode`) were also flagged
during the sweep, but evidence so far (no `DelayNode`-related error, even
though a missing one would throw immediately at class-declaration time)
suggests those files aren't actually reachable from the current import
chain — left alone rather than speculatively polyfilled ahead of any
evidence they're needed.

**Update: the GainNode-class fix was real, but device-testing it produced a
new symptom that took a long detour to actually diagnose — a blank white
screen at launch, no buttons, no crash report, and (seemingly) zero syslog
output.** Worth recording the detour in full since the eventual lesson is
reusable.

First hypothesis (wrong, but not unreasonable at the time): a temporary
`console.log(...)` diagnostic had just been added directly at
`rnGlobalPolyfills.ts`'s own module-eval time (i.e. before React mounts) to
inspect what the GainNode-class polyfills actually produced at runtime.
Every `console.log` used successfully elsewhere in this project fires from
inside a button-press handler, never this early — so when the very next
on-device test white-screened, that looked like the obvious cause. Moved
the diagnostic into an exported function called from
`toggleStrudelProofOfLife()` on first press instead, shipped it, tested
again — **same white screen.** That build's startup code path was
otherwise identical to the last confirmed-working one, which was the first
real sign the console.log theory was wrong.

Second, much stronger piece of evidence: re-flashed the *exact same .ipa
bytes* from the earlier confirmed-working build (no rebuild at all, just
re-downloaded that CI run's artifact and reinstalled it) — **it also
white-screened.** Identical bytes behaving differently ruled out a code
regression entirely and pointed at something environmental: device state,
signing/provisioning, or network. Went deep down that path — checked the
`sideload:install` output (clean, no errors, "Done! 100%"), did a full
device power-cycle (no change), switched WiFi networks (2.4GHz and 5GHz
bands of the same router — no change), manually set DNS to 8.8.8.8 on both
bands (no change, ruling out a filtering DNS server), checked
Settings → General → VPN & Device Management (both the Capacitor and RN
app's developer profiles showed "Verified", and no "Unable to Verify
App"/"Untrusted Developer" alert had ever appeared, which argued against
the on-first-launch Apple code-signing-verification-needs-internet theory
that matched the symptom shape from web research). None of this was
wasted motion exactly — it genuinely ruled out real candidate causes — but
none of it was the actual bug either.

**What actually resolved it**: re-ran the syslog capture, but this time it
happened to be live *before* the relaunch instead of started a moment
after, and caught a real error that every previous capture attempt had
simply missed the timing window for:
`ReferenceError: Property 'BaseAudioContext' doesn't exist`, thrown during
`[runtime not ready]`, immediately after `@strudel/core loaded` — i.e. at
MODULE IMPORT time, within milliseconds of process start, before React
ever mounts. **This crash has no tail — it's not a hang, it just happens
too fast for a syslog tail started even slightly late to catch anything at
all**, which is exactly why it kept presenting as "zero output, process
alive, no crash report" and got misread as a genuine hang for several
rounds. Lesson for next time a white-screen-at-launch bug needs on-device
diagnosis: **start the syslog tail and confirm it's actually running
*before* asking for the relaunch, not after** — a capture that starts even
a second late can look identical to a real hang for a crash this fast, and
will burn a lot of time on wrong theories (environmental, install,
network) before anyone thinks to question the capture's own timing.

Root cause, once actually visible: `superdough/vowel.mjs`'s top-level
`if (typeof GainNode !== 'undefined') { ...; BaseAudioContext.prototype.
createVowelFilter = ...; }` guard now passes (since `GainNode` was
polyfilled in the fix above), and its body references bare
`BaseAudioContext` with **no guard of its own** — this is exactly the same
prototype-patch pattern `installFeedbackDelay()`/superdough's own
`feedbackdelay.mjs` and `reverb.mjs` use (`BaseAudioContext.prototype.X =
...`), and it's precisely why the earlier `new SomeCapitalizedName(...)`
grep swept past it: it's a **prototype assignment, not a `new` call**, a
different shape than everything the sweep was looking for. Confirmed
`BaseAudioContext` is a real exported runtime class from
`react-native-audio-api` (`export { default as BaseAudioContext } from
'./core/BaseAudioContext'` in `api.ts`), not just a TS type — despite
`channelRoutingNodes.ts` importing it with `import { type BaseAudioContext
} from 'react-native-audio-api'` (a `type`-only import, which was
correct for that file's own purposes but doesn't tell you whether the
underlying export is type-only overall). Polyfilled the same way as
everything else. `reverb.mjs`/`feedbackdelay.mjs` reference the same bare
`BaseAudioContext` inside their own `AudioContext`/`DelayNode` guards —
this fixes all three regardless of whether those specific guards ever
pass, same as the earlier sweep's reasoning.

**General lesson for future global-polyfill sweeps in this codebase**:
grepping for `new SomeCapitalizedName(` finds constructor calls, but
misses `SomeCapitalizedName.prototype.method = ...` prototype-patching —
a second, real pattern this codebase's own `installFeedbackDelay()` uses
deliberately and superdough uses too. A thorough sweep needs both grep
shapes, not just one.

**CONFIRMED WORKING, on-device, end-to-end (2026-09-24).** Fresh install,
tailed syslog started and confirmed connected *before* asking for the
relaunch (per the lesson above), caught the whole startup cleanly:
`@strudel/core loaded` → `Running "main"` (React mounted, no white
screen) → `[superdough] AudioWorklets loaded` → `[superdough] ready` →
`[cyclist] start`, no errors. Real, unmodified `@strudel/core` +
`@strudel/mini` + `@strudel/webaudio` + `superdough` parsing a mini-notation
pattern, scheduling it, and rendering actual sound through
`webAudioShim.ts`/`react-native-audio-api` on a real device — the
proof-of-life button in `App.tsx` works. This is the first time the full
integration has worked end-to-end; the compat-layer work from earlier in
this file (worklets, `LiveAudioParam`, the channel-routing shim, the
global polyfill sweep) is what made it possible.

**Confirmed screen-lock survival for a real Strudel pattern (2026-09-24).**
User report: "the pattern is running with the screen locked." This is the
core architectural bet this entire rewrite was made for (see "Why the
rewrite" at the top of this file) — a real, unmodified Strudel pattern,
scheduled by `@strudel/core`'s own `Cyclist`, kept playing audibly under
screen lock, the exact failure mode that killed the Capacitor prototype.
Not a rigorous syslog-traced test like the original Capacitor diagnosis —
an informal by-ear confirmation — but a strong signal the bet paid off.

**Gap found and fixed: reverb (`.room()`) was silently dead
(2026-09-24).** `superdough/reverb.mjs` gates its entire effect behind
`if (typeof AudioContext !== 'undefined')` — a plain feature-detection
guard. An earlier pass through this file deliberately left `AudioContext`
unpolyfilled, reasoning correctly that `getAudioContext()`'s own fallback-
construction path should never fire (since `strudelSetup.ts` always
injects a real context first) — but that reasoning was about a different
code path than reverb.mjs's guard, and had the unintended side effect of
disabling reverb entirely, no error at all. Swept the actual bundled
`superdough/dist/index.mjs` (not the loose source files — Metro resolves
the bundle) for every bare `AudioContext` reference and confirmed exactly
3 total: two lazy fallback-constructors (unaffected, since they still
only fire if nothing was injected) and this one guard — so polyfilling
`AudioContext` in `rnGlobalPolyfills.ts` only unlocks reverb, nothing else
was silently gated on it. Added `.room(0.6)` to the proof-of-life pattern
in `strudelSetup.ts` specifically to exercise this on the next on-device
test.

**Update: the AudioContext polyfill itself is confirmed correct — no
crash, no error, `[cyclist] start`/`[superdough] ready` both fire clean —
but the reverb tail still isn't audible on-device.** A/B tested the exact
same pattern (`.room(0.6)` added to `web-demo/src/strudelTest.ts` too, for
parity) in a real browser: **noticeable reverb on web, none on mobile.**

Traced this past our own code entirely. The impulse-response generation
itself checks out: `reverbGen.generateReverb()`'s noise-decay buffer is
built via plain synchronous writes into `buffer.getChannelData(n)`, and
read the native implementation directly
(`AudioBufferHostObject.cpp`'s `getChannelData` — calls
`audioBuffer_->getSharedChannel(channel)` and wraps it in a `jsi::
ArrayBuffer` with no copy) — this genuinely is a live, shared-memory view
on `react-native-audio-api`, so writes should persist into the buffer the
convolver actually renders from. For this specific pattern (no
`.roomlp()` set), superdough's own post-processing step
(`Pn()` in the bundled source) even short-circuits synchronously
(`if (t == 0) { a(e); return; }`) rather than going through an
`OfflineAudioContext` render pass at all, ruling that out as a factor too.

That leaves `ConvolverNode` itself — the actual FFT-based convolution
DSP — as the remaining suspect, and checking upstream confirms it's a
real, currently-open gap, not ours to fix: `software-mansion/react-
native-audio-api` has two **open, unmerged** PRs against `ConvolverNode`
as of today (2026-09-24), after our installed `0.13.5`/latest `0.13.6`:
PR #1308 ("refactor: changes for the wpt convolver and delay") explicitly
fixes "do not zero nyquist component… because our fft implementation
treat[s] those values this way" — an FFT correctness bug in the shipped
convolution code. PR #1309 ("refactor: more complex refactors connecting
with convolver and delay") is literally marked "NOT FINISHED" in its own
description and specifically calls out "convolver needs to handle
changing input channel count or changing channel count of impulse
response" — a channel-count mismatch class of bug, which lines up with
our case (a stereo impulse response feeding into whatever channel count
the signal chain is actually running at). Neither fix has shipped in any
released version yet.

**Conclusion: reverb (`.room()`) is blocked on an upstream
`react-native-audio-api` `ConvolverNode` bug, not fixable from application
code.** Same category as the already-documented `AudioWorkletNode`/
`DynamicsCompressorNode`/`ChannelMergerNode` gaps — a real missing/broken
primitive in the underlying library. Leaving `AudioContext` polyfilled
(it's harmless and correct on its own, and unlocks the code path
correctly) but marking `.room()` itself as **known-broken, upstream-
blocked** rather than continuing to debug it from this side. Worth
revisiting once `react-native-audio-api` ships a release containing
#1308/#1309 (or their eventual merged equivalents).

**How likely is this to land soon? Checked the actual PR/commit activity,
not just guessed:** both PRs were opened the same day as this diagnosis
(2026-09-24, 11:19/11:37 UTC) and last updated a few hours later (14:45
UTC) — active, same-day work, not a stale branch. The author, `mdydek`,
merged **4 other PRs to this repo that same day**, including two more
`fix:` commits — looks like a maintainer in the middle of a focused push
on Web Platform Test audio-node correctness specifically that day, not a
one-off. PR #1308 (the Nyquist/FFT fix) isn't a draft and its CI was just
running (`mergeable_state: unstable`, not blocked) — close to landing.
PR #1309 (the channel-count fix) is earlier-stage — literally marked "NOT
FINISHED" in its own description — so likely slower. The package also
ships frequently: three patch releases in the week before this diagnosis
(`0.13.4`/`0.13.5`/`0.13.6`). **Reasonable expectation: #1308 lands within
days, a release containing it not long after; #1309 less certain but
clearly active, not shelved.** Worth just re-testing `.room()` again in a
week or two rather than treating this as indefinitely blocked — don't let
it get lost in the shuffle of everything else in this file.

## Real sample-based patterns (`s("bd sd")` etc.) — first attempt (2026-09-24)

Added a second demo button (`toggleStrudelSamplePattern()` in
`strudelSetup.ts`, mirrored in `web-demo/src/strudelTest.ts`) exercising
superdough's *sample* trigger path (`sampler.mjs`) rather than the synth
path the first proof-of-life button uses — flagged earlier in this file
as the biggest untested gap, since real-world Strudel usage skews
sample-based. Refactored both files to share one lazy-initialized
scheduler/`AudioContext` across both demo buttons (`ensureSchedulerReady()`
/ `ensureScheduler()`), tracking which pattern is active via a single
`activeDemo` variable instead of one boolean per button — real Strudel
usage is one engine with a switchable pattern, not one engine per pattern,
and standing up a second `AudioContext` + a second `repl()` per demo
button would double the audio engine for no reason.

Swept `sampler.mjs`/`util.mjs` (its only local import) for the same class
of bare-global bugs found throughout this integration
(`new SomeCapitalizedName(...)`, `SomeCapitalizedName.prototype.`,
`typeof SomeCapitalizedName`) before writing any code, to avoid a wasted
build cycle: clean — only `new Error(...)` (universal) and `new URL(...)`,
and confirmed `URL` is already a real RN-core global
(`react-native/Libraries/Core/setUpXHR.js` calls
`polyfillGlobal('URL', ...)` unconditionally), not something this project
needs to add. `fetch` is likewise already a standard RN global. No new
polyfills needed for sample loading at all.

**Confirmed working on web first** (same "isolate our usage from the RN
shim" methodology that caught the missing `registerSynthSounds()` bug
earlier) — real network fetch + `decodeAudioData` against a real GitHub-
hosted sample bank, `s("bd sn")` audible. **But the snare sounded
noticeably worse than real strudel.cc's own defaults** — investigated and
found two compounding, genuine bugs in this demo, not a real "sample
quality is just worse" issue:

1. **Wrong bank.** Only loaded `github:tidalcycles/dirt-samples`
   (borrowed from a JSDoc `@example` in `sampler.mjs`'s own source,
   which is a valid usage example but not what strudel.cc itself
   actually defaults to). Confirmed strudel.cc's real default init
   (`felixroos/dough-samples`'s own README, which documents exactly
   this) loads **six** manifests from
   `https://raw.githubusercontent.com/felixroos/dough-samples/main/`:
   `tidal-drum-machines.json`, `piano.json`, `Dirt-Samples.json`,
   `EmuSP12.json`, `vcsl.json`, `mridangam.json`.
2. **Wrong sample name.** Used `s("bd sn")` — but `sn` and `sd` are
   genuinely different entries in dirt-samples, confirmed by fetching its
   `strudel.json` manifest directly: `sn` resolves to
   `sn/ST0T0S0.wav` (looks like a raw synth-patch preset, not a real
   drum recording), `sd` resolves to `sd/rytm-00-hard.wav` (an actual
   Elektron Analog Rytm drum-machine sample). Should have been `sd`
   (matching `sampler.mjs`'s own JSDoc example pattern, which uses `sd`
   — this demo just typed `sn` instead, a genuine copy error, not a
   deliberate choice).

Also confirmed `tidal-drum-machines.json` alone has **no** plain `bd`/
`sd` keys — fetched it directly, 684 keys total, all machine-prefixed
(`AkaiLinn_bd`, `AJKPercusyn_sd`, etc., matching the docs' explanation of
`.bank("RolandTR909")`-style selection). So a plain `s("bd sd")` still
resolves through `Dirt-Samples.json` regardless of loading
`tidal-drum-machines.json` too — but loading the full default set matters
for any future pattern using named drum machines or the other instrument
categories (piano, EmuSP12, vcsl, mridangam), which is the actual point
of matching strudel.cc's real defaults rather than an arbitrary single
bank. Each `samples()` call only fetches a small JSON manifest and
registers names — actual audio files fetch+decode lazily per-sample on
first trigger (`sampler.mjs`'s own `loadBuffer`/`loadCache`) — so loading
all six is cheap, not six times the audio-loading cost.

Fixed in both `strudelSetup.ts` and `web-demo/src/strudelTest.ts`: load
the real 6-manifest default set, pattern changed to `s("bd sd")`.
**Re-tested on web after the fix — not yet re-confirmed, and not yet
tested on-device (mobile) at all for the sample pathway.** Given
`react-native-audio-api`'s `decodeAudioData` has already been proven to
work with a plain synthesized WAV (`testWav.ts`) but never yet with a
*real, network-fetched, third-party* WAV file, and given the reverb
`ConvolverNode` precedent this session (a correctly-wired code path that
still hit a native-implementation bug), don't assume the mobile sample
path is bug-free just because it's the same superdough code that worked
on web — device-test it before considering this done.

**Update: after the fix, `s("bd sd")` still sounded noticeably different
from real strudel.cc — investigated the user's specific hypothesis
(manifest load-order race) rather than assuming it was resolved.** The
six `samples()` calls were loaded via `Promise.all` (concurrent), not
sequentially like strudel.cc's own real init — a real, non-deterministic-
resolution risk if two manifests define the same plain name. Checked
every one of the six manifests directly (fetched each, inspected keys):
`EmuSP12.json` defines plain `bd`/`sd` too (`Bassdrum-NN.wav`/
`Snaredrum-NN.wav`), and — surprisingly — `Dirt-Samples.json` **as hosted
in `felixroos/dough-samples`** does NOT define plain `bd`/`sd` at all
(different content than `tidalcycles/dirt-samples`'s own `strudel.json`,
which does — two different manifests despite the similar names, don't
conflate them).

Didn't stop at manifest inspection — ran `superdough`'s actual installed
`samples()`/`getSound()` directly in Node (`dist/index.mjs`, the same
bundled file Metro resolves), once with the six manifests loaded
sequentially and once with `Promise.all`, and diffed the resolved
`getSound('bd')`/`getSound('sd')` results. **Identical in both orders** —
`EmuSP12/emusp12-bd/Bassdrum-01.wav` / `EmuSP12/emusp12-sd/Snaredrum-
01.wav` (an EMU SP-1200 drum machine, index 0) either way, since only one
of the six manifests defines those two plain names — no competing
registration to race against. **Conclusively rules out load order as the
cause of the reported sound difference for this specific pattern** — our
demo is genuinely resolving to the identical file real strudel.cc would.
Remaining candidates for the perceived difference: a stale browser
cache/module-state from testing before the earlier fix landed (Vite HMR
can preserve module-level state like `sampleBankLoaded` across an edit —
a hard refresh clears this), a `superdough` version drift in default
gain/normalization between what's installed here (`^1.3.0`) and whatever
strudel.cc's live site runs, or just not being a strictly fair A/B. Not
pursued further per direction — tabled as "close enough," not worth more
time chasing.

**Fixed anyway, independent of the above**: switched both `samples()`
loading loops (`strudelSetup.ts` and `web-demo/src/strudelTest.ts`) from
`Promise.all` to sequential `await`, matching strudel.cc's real behavior.
Doesn't change anything for `bd`/`sd` (proven above), but the
non-determinism was still a real bug waiting to bite some *other*,
actually-overlapping sample name later.

**CONFIRMED WORKING, on-device, end-to-end (2026-09-24).** Fresh build,
syslog tail confirmed connected before launch. Pressed "Real Strudel
Sample Pattern" — clean run, no errors: `[cyclist] start` →
`[sampler] load sound "bd:0:0".. done! loaded 54.4 KiB in 129ms` →
`[sampler] load sound "sd:0:0".. done! loaded 51.4 KiB in 104ms` →
audible kick + snare → `[cyclist] stop`. Real network fetch (genuine
GitHub-hosted file sizes, not a local/synthesized buffer) +
`decodeAudioData` + playback, all working on-device. This closes out the
sample-based pathway — real-world Strudel usage skews sample-based over
synth-based, and it's now been proven working end-to-end on mobile, not
just on web.

## Effect-surface audit (2026-09-24)

With both synth and sample patterns confirmed end-to-end, audited
superdough's *whole* effect surface (every `fx.X` branch in
`superdough.mjs`'s main trigger function, not just the AudioWorkletNode-
based effects already swept for missing globals) before assuming the rest
"just works" because it's built from already-confirmed native primitives.

Re-ran the exhaustive bare-global sweep (`new X(`, `X.prototype.`,
`typeof X`) across *every* reachable superdough file at once, not
incrementally. Clean — everything found is already polyfilled or a
universal JS builtin. The polyfill set built up over this whole
integration is genuinely comprehensive; no new missing-global bugs.

**One real gap found**: cross-checked every `registerProcessor(...)` call
in `worklets.mjs` against this project's own tracking and found superdough
registers **15** worklet processors total, not the 14 accounted for (10
ported + 4 documented blockers). `djf-processor` (a single-knob DJ
mixer-style crossfade filter, used by `.djf()`) had simply been missed —
never ported, never flagged as blocked either. Ported it
(`djfProcessor.ts`, following the exact established pattern — self-
contained `process()`, per-channel state via `createState()`, matching
`ladderProcessor.ts`'s shape since both are stateful per-channel filters),
parity-tested (5 cases, matches superdough's real `DJFProcessor`), added
demo buttons to both `App.tsx` and `web-demo`, copied the verbatim
processor source into `web-demo/public/worklets/superdough-processors.js`.
Confirmed working on web, then confirmed working on-device too.

Everything else in the effect surface (`.cutoff()`/`.hcutoff()`/
`.bandf()` filters, `.pan()`, `.phaserrate()`, `.compressor()`,
`.tremolo()`, `.vowel()`, orbit-level delay/reverb) is built from native
`react-native-audio-api` primitives already individually confirmed
working (`BiquadFilter`, `GainNode`, `ConstantSourceNode`,
`StereoPanner`; `AnalyserNode` also confirmed implemented, for
`.analyze()`) — but none of them have been exercised through an actual
real Strudel pattern parameter yet, only via isolated native-node demo
buttons. Orbit-level delay (`orbitBus.getDelay()`) and reverb
(`orbitBus.getReverb()`) both route through the same `BaseAudioContext.
prototype.createFeedbackDelay`/`createReverb` patches already fixed
earlier — confirmed by reading `superdoughoutput.mjs`'s `Orbit` class
directly, not a separate code path, so no new bug there (reverb is still
blocked on the same upstream `ConvolverNode` issue either way).

**Escalation: `.room()`/`ConvolverNode` upgraded from "silently produces
no sound" to "crashes the app natively" (2026-09-24).** After building
the combined effect-surface test button and the shared-scheduler
refactor, a routine re-test of the *original* proof-of-life button (which
still had `.room(0.6)`, unchanged since the earlier silent-reverb
diagnosis) reported "the first Strudel button crashes the app" — a
regression from every earlier confirmed-working test of that exact
pattern. Pulled the actual crash report (`pymobiledevice3 crash pull`,
same standard this file has held to throughout — never guess when real
device data is available) rather than assuming: a genuine **SIGSEGV**
(`EXC_BAD_ACCESS`, `KERN_INVALID_ADDRESS at 0x30` — a small-offset
null-pointer dereference), on thread `AURemoteIO::IOThread` (the real
audio render thread), with this exact stack at the fault:

```
audioapi::ThreadPool::wait()
audioapi::ConvolverNode::performConvolution(...)
audioapi::ConvolverNode::processNode(...)
audioapi::AudioNode::processAudio(...)
```

Reproduced identically twice in a row (two separate crash reports, same
signature, ten seconds apart). This is 100% inside `react-native-audio-
api`'s own native `ConvolverNode` C++ implementation — no JS/TS frames
anywhere in the stack, confirming (again) it's not fixable from
application code. Plausible mechanism, not fully root-caused: the
shared-scheduler refactor means the same orbit's reverb node can now be
triggered/regenerated repeatedly across separate demo-button presses in
one app session (previously each demo effectively got a fresh setup),
and `Orbit.getReverb()`'s regenerate-on-change logic
(`superdoughoutput.mjs`) plus `ConvolverNode`'s own internal
`ThreadPool` may not handle a buffer being swapped/regenerated while a
previous convolution job is still in flight on the render thread — a
classic use-after-free/race shape, and exactly the kind of thing PR
#1309 ("NOT FINISHED... convolver needs to handle changing... impulse
response") is already known to be working on. Not confirmed at the
C++ level (would need to read react-native-audio-api's actual
`ConvolverNode.cpp`, not attempted this pass), but the two already-known
open upstream PRs against this exact class make a threading/regeneration
bug entirely consistent with prior evidence, not a surprising new
category of failure.

**Action taken: removed `.room()` from every demo pattern in both apps**
(`strudelSetup.ts`, `web-demo/src/strudelTest.ts`) — it's not safe to
leave in anything a user is expected to press repeatedly. This is a
stronger statement than the earlier "known no-op, re-test later" — until
upstream ships a fix, `.room()` should be treated as **crash-risk, not
just non-functional**, anywhere in this codebase (worklet demos, the real
app when it's eventually built, etc.), not merely absent from the demo
harness.

## Individual per-effect real-pattern demos (2026-09-24)

The combined effect-surface test (`.cutoff().pan().phaser().phaserdepth().
vowel().tremolo().compressor()` all stacked) was reported as "very faint
and clipped" on-device. Stacking six gain-affecting effects (compressor's
20:1 ratio, tremolo's depth-modulated gain, vowel's narrow-band summing,
phaser's own filtering) plausibly explains that on its own — but that
can't be told apart from a real per-effect bug without testing each in
isolation. Split into 15 individual demo buttons, one real Strudel
pattern per effect, added to both `App.tsx`/`strudelSetup.ts` and
`web-demo` (`strudelTest.ts`/`main.ts`) — data-driven (one `effectDemos`
array + one generic `toggleEffectDemo(id)`/one shared render loop) rather
than 15 near-duplicated functions and UI blocks, in both apps.

Covers the 8 already-known native-primitive effects from the combined
test individually (cutoff, hcutoff, bandf, vowel, tremolo, compressor,
pan, phaser), **plus** every other named effect in superdough's fx
surface that had only ever been exercised via an isolated native
`AudioWorkletNode` demo button, never through the actual pattern-chain
method a real Strudel pattern would use (a different code path in
`superdough.mjs` — `.crush()`/`.coarse()`/`.shape()`/`.distort()`/
`.delay()`/`.djf()`/`.transient()`). `.room()` deliberately excluded
entirely, per the crash finding above.

**Update: confirmed on-device — the `.room()` removal fix worked (no
crash across 16+ start/stop cycles), and one new gap found (2026-09-24).**
`[getTrigger] error: Property 'AudioNode' doesn't exist`, tied to a
sample-pattern trigger that loaded slower than its scheduled time
(`ac.currentTime > t` — a real "loading sound took too long" branch in
`sampler.mjs`, not a bug in the loading itself). Traced to
`helpers.mjs`'s `releaseAudioNode(node)` — `if (!(node instanceof
AudioNode)) { throw ...; }` — a bare `instanceof` check, a pattern the
bare-global sweep hadn't specifically searched for before (distinct from
`new X(`/`X.prototype.`/`typeof X`). Swept the whole bundle for
`instanceof [A-Z][a-zA-Z]*` and found a second one in the very same
function, checked right after: `instanceof AudioScheduledSourceNode` —
would have thrown next, immediately after fixing just the first one, so
fixed both in the same pass. Both real exported classes from
`react-native-audio-api`, confirmed via `api.ts`. See
`rnGlobalPolyfills.ts` for the fix.

**Confirmed on-device (2026-09-25): the AudioNode/AudioScheduledSourceNode
fix worked** — 20+ start/stop cycles across most of the demo buttons, no
crash, no `AudioNode` error, sample loading clean. Two smaller findings
from that same round:

- **Vowel Filter (and by extension the combined "Effect Surface Test")
  plays noticeably quieter than other effects.** A/B tested directly:
  also quiet on `web-demo` (real, unmodified browser Strudel/superdough).
  **Not a bug** — a narrow-formant bandpass filter genuinely discards
  most of a sawtooth's harmonic energy by design; the `makeupGain: 8`
  boost in `vowel.mjs` isn't enough to fully compensate. Real Strudel
  behavior, same everywhere. No fix needed.
- **Real bug: after pressing several demo buttons in a row (including a
  filter-based one), the Sample Pattern demo's "bd" started sounding
  thin/hi-hat-like instead of a bass drum — correct again after a fresh
  app launch.** Traced to `nodePools.mjs`'s `getParams(node)`
  (`if (value instanceof AudioParam)`) — `AudioParam` was never
  polyfilled, and filters/compressor/supersaw all use pooling
  (`getNodeFromPool()` in `helpers.mjs`/`superdough.mjs`/`synth.mjs`).
  `releaseNodeToPool()` (called from `Chain.releaseNodes()`'s plain
  `Array.prototype.forEach`) would throw on any pooled node's release,
  which **aborts the forEach loop immediately** — every node positioned
  after the failing one in that hap's list never gets disconnected,
  leaking a still-connected node into the shared output bus. A leftover
  filter left in the graph would keep coloring every sound afterward,
  including a totally unrelated later sample — plausible explanation for
  both the timbre change (a stuck highpass-ish leftover stripping bass)
  and why a fresh launch fixed it (no leaked nodes yet). Fixed by
  polyfilling `AudioParam` (a real react-native-audio-api export,
  confirmed via `api.ts`) — see `rnGlobalPolyfills.ts`.

**CONFIRMED WORKING, on-device (2026-09-25).** Same test as before (many
demo buttons pressed in sequence, including a filter-based one, ending
with Sample Pattern) — clean syslog across three separate app sessions,
no `AudioNode`/`AudioParam` errors, sample loads all clean, and "bd"
sounded correct. Cross-pattern state leak confirmed fixed.

**Related, still-open, lower-severity gap** (already flagged earlier in
this file, in "LiveAudioParam needed real automation methods"): even with
`AudioParam` now a resolvable global, `getParams()`'s `instanceof
AudioParam` check still won't find `LiveAudioParam`-backed params (our
own worklet shim's automation class, used by `DynamicsCompressorNode`/
`FeedbackDelayNode` — both poolable) — `LiveAudioParam` isn't a subclass
of the real `AudioParam`. So `cancelScheduledValues` still won't get
called on THOSE specific params during pool release, meaning stale
scheduled automation could still linger audibly on a reused pooled
compressor node specifically. Narrower and less severe than the crash-
class bug just fixed (this one doesn't throw or abort anything, it just
silently misses those particular params), not addressed in this pass.

**Update: this pooling gap is now fixed (2026-09-25).** User specifically
asked to close this out. Confirmed `FeedbackDelayNode` is NOT actually
affected — it's a per-orbit singleton (`Orbit.delayNode` in
`superdoughoutput.mjs`), never pooled via `nodePools.mjs`'s
`getNodeFromPool()`/`releaseNodeToPool()` mechanism at all; only
`DynamicsCompressorNode` (via `getNodeFromPool('compressor', ...)` in
`helpers.mjs`) is genuinely pooled and has `LiveAudioParam`-backed named
properties (`threshold`/`knee`/`ratio`/`attack`/`release`). Fixed with
the same `Symbol.hasInstance` technique already used for `AudioWorkletNode`
in `webAudioShim.ts`, applied to `AudioParam` (an external class this
project doesn't own, so patched onto the constructor after import in
`rnGlobalPolyfills.ts` rather than defined inside the class body) —
preserves the default `instanceof` behavior for genuine native
`AudioParam` instances via the same prototype-chain check `instanceof`
would otherwise do (`AudioParam.prototype.isPrototypeOf(x)`), while also
accepting `LiveAudioParam`. Verified structurally (typecheck/lint/tests
clean, mirrors an already-proven pattern) rather than via an on-device
audible test — the actual symptom (stale automation surviving on a
*reused* pooled compressor node) is inherently hard to reliably reproduce
by ear in a demo setting, so this one is trusted on code-review grounds,
unlike every other fix in this file.

## Verified: `evaluate()` (dynamic pattern-string eval) on Hermes (2026-09-25)

User asked to verify this before moving on to building the real app.
Added a dedicated demo (`toggleStrudelEvaluateTest()` in
`strudelSetup.ts`, mirrored in `web-demo`) that goes through
`@strudel/core`'s actual `evaluate()` — turning a raw pattern-code STRING
into a running pattern via `evaluate.mjs`'s `safeEval()`
(`Function(body)()`) — rather than a direct JS API call like every other
demo in this file. This was the real open question flagged earlier: does
Hermes support the `Function()`-constructor form of dynamic eval. (Hermes
restricts *direct/local* eval — the kind that can read/write local
variables of the calling scope — but `safeEval()` was deliberately
written using the `Function()` constructor specifically, which doesn't
need that capability.)

Since `Function(body)()` evaluates in global scope, not this module's own
scope, `note`/`s` are assigned directly onto `globalThis` before calling
`evaluate()` so the code string can reference them by name — sidesteps
the separate, unrelated question of whether Metro supports dynamic
`import()` (what a real browser REPL's `evalScope(import(...))` would
normally use), which has nothing to do with what this demo is actually
testing.

**Confirmed working, both platforms — including on-device (2026-09-25).**
Web: identical output to the proof-of-life pattern, as expected (real
browsers always support this). Mobile: same result, clean syslog, no
errors. **Hermes genuinely supports the `Function()`-constructor form of
dynamic eval** — the open question this demo existed to answer. This
means loading/running a pattern from raw text (a saved composition, a
config file, a future in-app pattern editor) is architecturally viable on
this platform, not just patterns hardcoded into the app's own TypeScript.

## Android (2026-09-25): first device run, and a UI/audio-thread deadlock

**Workflow.** Expo CNG, all local on Linux, no CI needed: `npx expo run:android --variant release --no-bundler` builds (Gradle, ~25 min cold, ~30s incremental) and `adb install`s to the USB-connected Pixel 10. Debug via `adb logcat -v threadtime ReactNativeJS:V AndroidRuntime:E DEBUG:V libc:F ActivityManager:E '*:S'` (start the tail BEFORE relaunching, same lesson as iOS; the buffer only holds a few minutes so capture to a file). Native crashes: `adb logcat -b crash`, tombstones in `/data/tombstones` (readable via `adb shell`). ANR/freeze (no crash, no log): `adb bugreport br.zip` then `unzip br.zip 'FS/data/anr/*'`; `/data/anr` isn't directly readable but the bugreport includes full thread stacks. The startup polyfill set from iOS transfers unchanged: app launched clean with no new missing globals.

**The deadlock.** Tremolo/compressor/phaser froze the app (pattern plays 1-2s, a small chunk of audio loops, UI dead, Android offers to close it). No crash, no log; the ANR dump showed the audio thread (`AAudio_1`, inside `WorkletsRunner::executeOnRuntimeUnsafe`) and the UI thread (`UIScheduler::triggerUI`) each waiting on a lock the other held. Cause: a Reanimated `SharedValue` read from a non-UI worklet runtime (`mutable.getSync()`) does a synchronous hop onto the UI runtime, and a write (`setAsync`) queues a job onto the UI thread. Our audio worklets read every param via `.value` each block, and the shim also wrote leftover debug counters each block. **Fix: all state shared with an audio worklet uses `createSynchronizable` from `react-native-worklets` (`getBlocking()`/`setBlocking()`, a plain mutex, any thread) instead of `makeMutable`/`SharedValue`.** Applies to `LiveAudioParam`, `webAudioShim.ts` (params, schedule, port mailbox), `compressorNode.ts`, `feedbackDelay.ts`. Rule: never read or write a `SharedValue` from inside a `WorkletProcessingNode`/`WorkletSourceNode` callback. Confirmed on-device. (iOS never showed it, likely thread-timing luck; the fix applies there too.) `liveCrush.ts` (unused spike) still uses SharedValue.

**Android findings, round 2 (2026-09-25), all fixed and confirmed on the Pixel:**
- **Nodes were never released (both platforms).** superdough registers cleanup via `node.onended = fn` (`onceEnded`); react-native-audio-api only has camelCase `onEnded`, so the assignment was a silent no-op and NO node was ever released. Every hap leaked its effect chain (live worklet nodes grew ~2/s; per-block cost grew, timing drifted, a "flam" artifact appeared, eventual native crash, and the occasional wrong/weak `bd`). Fixed by aliasing `onended` -> `onEnded` on `AudioScheduledSourceNode.prototype` in `rnGlobalPolyfills.ts`. Live count now stays 1-2. Likely present but hidden on iOS (more CPU headroom); iOS retest pending.
- **Blips = audio underruns.** Oboe's default buffer (~2 bursts) has no headroom for JS worklet callbacks. `patches/react-native-audio-api+0.13.5.patch` (AudioPlayer.cpp) sets the buffer to max capacity (1920 frames, ~40ms) after the stream opens. Latency is irrelevant for this app.
- **Hermes SIGSEGV/SIGBUS on node creation.** For `'AudioRuntime'` the library sets `shouldLockRuntime = false`, so the audio thread runs worklet jobs unlocked while the JS thread's `createWorkletProcessingNode` runs JS on the same runtime. Same patch file set (BaseAudioContextHostObject.cpp) forces `shouldLockRuntime = true`. This is common C++ so it also applies to iOS on its next build (untested there).
- **JS in the audio callback is expensive on Android Hermes.** The patch also logs per-callback render time (`SoundWalkAudio` tag: avg/max ms, over-budget count, xruns) every ~1s; budget is 2.67ms/128-frame block. Coarse ~0.4ms, transient was ~1.5ms (now optimized: inlined closures, hoisted state, exp for pow), distort ~2ms. Expect to optimize other processors the same way if a real pattern stacks several. Diagnostics to remove eventually: the patch's timing/xrun log and the `[WORKLET-NODES]` counter in `webAudioShim.ts`.

- **Fan-out corruption (library bug; fixed by forcing explicit stereo).** react-native-audio-api nodes process IN PLACE on their input's buffer, and a node's "already processed this quantum" cache returns its own (never written) buffer, so a node feeding two consumers hands the second one silence (delay/reverb sends got nothing: no echoes), and consumers mutate the shared source (vowel's 5 parallel filters cascaded to silence). Explicit channel-count mode makes a node mix into its OWN buffer, which fixes both. So every node superdough creates is explicit stereo: bare `new GainNode/StereoPannerNode/WaveShaperNode` via subclasses in `rnGlobalPolyfills.ts`; `createGain/createBiquadFilter/createStereoPanner/createWaveShaper/createDelay` overridden in `installWebAudioShim`. Confirmed on-device: delay echoes match web, vowel identical to web. Worklet effect nodes are not explicit (linear chains only, no fan-out). Also: the orbit delay gets a silent always-on `ConstantSourceNode` (no tail-time) held on the instance so it isn't GC'd. Likely applies to iOS too (shared native code): retest there.
**Android screen lock / background audio (2026-09-25), confirmed on the Pixel: plays through lock with perfect time.** Two parts, both needed:
1. **Foreground service.** react-native-audio-api's Expo plugin already declares `CentralizedForegroundService` (mediaPlayback), but it only starts when a playback notification is shown. `src/audio/backgroundPlayback.ts` shows/hides a `PlaybackNotificationManager` notification whenever Strudel (wrapped `scheduler.start/stop`) or a native demo plays, and requests `POST_NOTIFICATIONS` at runtime (Android 13+; also added to `app.json` permissions). After changing `app.json`, run `npx expo prebuild --platform android --no-install` (android/ is generated).
2. **Audio-driven scheduler clock.** RN Android drives JS timers from the display Choreographer, so `setInterval`/`setTimeout` stop on lock; audio kept rendering but Strudel's `setInterval`-based Cyclist stopped scheduling (log showed ~414 queued "skip query: too late" flushed on unlock). `src/audio/audioClock.ts` replaces it: a silent `WorkletSourceNode` ticks every ~10ms of audio time and calls `scheduleOnRN`, which doesn't depend on frame callbacks; `repl()` accepts injected `setInterval`/`clearInterval`. Any future app code that needs background timers (e.g. location-driven logic) must not rely on plain `setInterval` on Android.

**iOS retest (2026-09-26), confirmed on-device: everything passes.** Delay echoes, vowel (identical to web in sound and volume), all filter effects, DJ Filter -> Coarse switching, and screen lock all work on iOS with the shared changes. Two more bugs found and fixed along the way:
- **Dangling AudioParam input pointer (native crash, audio thread).** `AudioNode::disconnect()` only dropped node connections and `~AudioNode` never removed itself from target AudioParams' raw `inputNodes_`, so a released modulator left a dangling pointer that `AudioParam::processInputs` dereferenced (iOS SIGSEGV shortly after stopping a filter pattern). Exposed by finally releasing nodes via `onended`. Fixed in `patches/react-native-audio-api+0.13.5.patch` (AudioNode.cpp `cleanup()` and AudioGraphManager.cpp `handleDisconnectAllEvent`).
- **Sticky orbit effects (volume drop).** superdough adds the orbit-level DJ filter once per orbit and it keeps the last note's value, so every later pattern played through it until app restart (Coarse became nearly inaudible after DJ Filter). `strudelSetup.ts` now calls `resetGlobalEffects()` on every `scheduler.start()`; the web demo does too. In the real app, decide deliberately when to reset orbit state (per pattern/zone change).
The audio-api patch now covers 4 files (AudioPlayer.cpp is Android-only; the rest is shared C++).

**Effect cost benchmark (2026-09-26, Pixel 10 / Hermes; budget 2.67 ms per 128-frame block).** Full details: `src/audio/benchmark.ts` (Effect Benchmark button in the app; runs JS-thread and audio-runtime passes). Key findings:
- The effect DSP math is tiny (8-90 us/block on the JS thread; only chebyshev distort is heavier at ~270 us). The audio-thread cost is dominated by running JS in the worklet runtime: the same `process()` is ~2-8x slower inside the audio runtime (tight warm loop: coarse 69, transient 152, ladder 384 us), and real-time cadence (one call per 2.7 ms: cold caches, low CPU clock) adds another ~2-4x.
- Measured live cost per voice (fetch + DSP, us/block, after optimizations): coarse 260, crush 270, shape 322, distort 335, djf 380, lfo/tremolo 462, transient 516 (10-19% of the budget EACH). So a few stacked voices/effects exhaust the budget; this will be the bottleneck in the real app. Sample playback + native filters/delay/gain cost ~0.1 ms total.
- Optimizations done: audio-thread `Synchronizable.getBlocking()` costs 10-20 us per read, so params are now cached behind one per-node version counter (`ParamVersion`/`readCachedParams` in liveAudioParam.ts); the library's per-block typed arrays are 1.5-3x slower to access from JS than ordinary local Float32Arrays, so `webAudioShim.ts` copies into worklet-local buffers around `process()`. Together only ~5-30% live gain (cold-cadence dominated).
- Reverb is native (ConvolverNode), 0% Hermes per block; its cost scales with IR length (capped at 0.6s decay = 0.9s IR in `reverbGuard.ts`). One-time JS costs are small: noise buffers 3-5 ms each (crackle regenerates every note, 3 ms), reverb IR generation ~5 ms.
- Direction: real headroom needs native. Options, cheapest first: (1) rebuild memoryless effects from built-in native nodes (shape/distort/crush via `WaveShaperNode` curves, djf via BiquadFilter, LFO via native oscillator into AudioParams); (2) C++ nodes via the library's extension API (nightly-only) or our own patch, shared by iOS and Android; (3) keep optimizing JS (little left). Screen-off note: with the screen off, audio-thread param reads measured ~1.1 ms each on Android (CPU throttling / contention), worth its own investigation.
**Native wave-shaper versions of shape/distort (2026-09-26), confirmed on-device.** `src/audio/worklets/nativeShapers.ts` replaces the `shape-processor`/`distort-processor` JS worklets with GainNode -> WaveShaperNode -> postgain GainNode (zero JS per audio block). The curve is computed by running the existing processor's own math over a -1..1 ramp (8192-pt LUT, cached), so it matches: on-device level check of a 0.3 sine gave native == JS == predicted within 0.5% for shape, scurve distort and fold (`runShaperComparison` in benchmark.ts). Gotchas: (1) react-native-audio-api IGNORES a `curve` passed in the WaveShaperNode constructor options (output stayed a pass-through); assign `node.curve = ...` after construction. (2) The curve can only be set once per node, so changing the amount swaps in a new WaveShaperNode (superdough sets it once, before connecting, so the curve is built lazily at first connect). (3) WaveShaperNode clamps input to [-1,1], unlike the worklet (matters only for very hot signals into fold/sinefold/chebyshev). A/B demo buttons: `*-js` demos set `jsWorklets: true` (uses `setNativeShapersEnabled(false)`). A 6-voice chord through the JS distort did NOT underrun (about 6 x 335us of the 2.67 ms budget), so the native gain is headroom for bigger patterns, not a fix for a current glitch.

**C++ effect kernels (2026-09-26): infrastructure + every stateful/dynamic effect ported.** For effects that can't be rebuilt from native nodes. We patch react-native-audio-api (`patches/react-native-audio-api+0.13.5.patch`, 18 files; the extension API is nightly-only, see above) so the existing `WorkletProcessingNode` (effects) and `WorkletSourceNode` (sources) can run a **named C++ kernel instead of calling a JS worklet**: zero Hermes on the audio thread, no worklet-runtime lock/hop, no per-block ArrayBuffer/typed-array creation. Pieces:
- `common/cpp/audioapi/dsp/SoundWalkKernels.{h,cpp}`: the kernels, plain C++ with NO library types (portable to the extension API later). `runKernel(id, in, out, channels, frames, params, state, sampleRate, currentTime)`. Params are a flat array of DOUBLES (JS numbers; 32-bit params broke bit-exactness, e.g. floor(0.02*48000) became 959) laid out as the JS processor's `parameterDescriptors` followed by "extra" params (documented per kernel in the .cpp; built on the JS side by `buildKernelParams` in nativeKernels.ts). `KernelState` = per-node state incl. dynamic buffers (delay line).
- `WorkletProcessingNode.{h,cpp}` / `WorkletSourceNode.{h,cpp}`: `setKernel(id)`/`setKernelParam(i, v)` (run on the audio thread via `scheduleAudioEvent`). Effect kernels read the (possibly aliased) input buffer and write the node's OWN `audioBuffer_` (never mutating the input; mono duplicated to both channels); source kernels write straight into the output at the scheduled start offset. `...HostObject.{h,cpp}` expose the two functions; `src/core/Worklet{Processing,Source}Node.ts` + `jsi-interfaces.ts` add the JS methods (tsc doesn't see them: the package's `lib/typescript` d.ts is used for types, `src/` at runtime, so casts are needed). Android CMake globs and iOS podspec globs pick up new files automatically.
- Ported kernels (all verified bit-close to the JS processors): coarse, transient, djf, ladder, feedback delay, compressor, lfo, envelope, pulse oscillator, supersaw oscillator. JS side: `src/audio/worklets/nativeKernels.ts` (`KERNELS` registry: id, kind, module, extraParams; `attachKernel`, `createNativeKernelNode`), hooked into `AudioWorkletNode` (`webAudioShim.ts`) and, for the dedicated classes, into `DynamicsCompressorNode`/`FeedbackDelayNode` (kernel mode when `areNativeKernelsEnabled()`). Crush, shape and distort use `WaveShaperNode` instead (`nativeShapers.ts`). The JS processors stay as the reference and the A/B fallback: `setNativeKernelsEnabled(false)` / `setNativeShapersEnabled(false)`; every native demo button has a `*-js` twin (`jsWorklets: true`, generated from `NATIVE_TWIN_IDS` in strudelSetup.ts).
- Known differences: parameter automation on kernel nodes (setValueAtTime/ramps) is applied immediately instead of at its scheduled time (superdough sets these once per note); supersaw starts from random voice phases in both versions (C++ uses its own RNG); lfo's array-valued "custom" shape is unsupported; the WaveShaper effects clamp input to [-1,1] (see above). iOS compile of the new C++ has NOT been verified (no iOS CI builds while Actions billing is limited; Android x86_64 and arm64 compile and run).
- **Verification tooling.** (1) `scripts/kernel-parity/run.sh` (desktop, no device): Jest (`src/audio/__tests__/kernelParityRefs.test.ts`) runs each JS processor over deterministic multi-block input and writes params/input/expected output; `parity.cpp` runs the C++ kernels on the same data and requires max |diff| <= 2e-6 per sample (currently 24 cases ALL PASS). Supersaw's random phases are made comparable by presetting the JS phases from the same LCG. (2) `runShaperComparison` in benchmark.ts (through the real graph: native vs JS analyser stats, all effects, 13/13 PASS on the emulator) and `runDemoSmokeTest` (plays every demo through real Strudel; verified each native kernel is instantiated). (3) The Android emulator works headless for this: `emulator -avd Medium_Phone -no-window -no-boot-anim -no-snapshot`, build with `cd android && ./gradlew :app:assembleRelease`, `adb -s emulator-5554 install -r ...` (expo's `--device` flag does not accept the serial). Emulator numbers say nothing about performance, only correctness.
**How to port another effect:** (1) implement it in `SoundWalkKernels.cpp` exactly matching the JS `process()` math (id in `KernelId`, a static function, a `case`; params doubles; mirror JS quirks and NaN/float32-accumulation behavior), (2) add an entry to `KERNELS` in nativeKernels.ts (+ `extraParams`), (3) add a case to `kernelParityRefs.test.ts` and run `scripts/kernel-parity/run.sh`, (4) add it to `runShaperComparison` and a `NATIVE_TWIN_IDS` demo, (5) regenerate the library patch with `npx patch-package react-native-audio-api --include '<regex of the source files>'` (never include `android/.cxx` build output; check `grep '^diff --git'` and that it applies to a pristine `npm pack react-native-audio-api@0.13.5` with `git apply --check`).
**Still open:** distort/DJ CPU headroom.

**CPU savings with runtime A/B switches (2026-09-27).** `src/audio/WEB_AUDIO_COVERAGE.md` (member-by-member Web Audio coverage table) listed the remaining savings; four are built, each behind a switch in `src/audio/optimizations.ts`, shown as a "CPU savings (A/B)" panel in the demo app (one build tests all combinations). **All confirmed on the Pixel 10 (2026-09-27)**, by measurement and by ear (same or better sound, no problems under screen lock); Pixel numbers below.
- **Audio load meter.** The patch now times every render callback natively (`AudioDestinationNode::renderAudio`, `soundwalk::RenderTiming`), reported as entry id 0 of `getKernelTimings()`. `measureAudioLoad()` (strudelSetup.ts) / the "Measure audio load (10 s)" card: start a demo, flip switches, measure; also logged as `[LOAD]` with the switch states. Load = render time / real time of the rendered audio; "worst callback" and "over budget" count single callbacks.
- **`nativeClock` (on):** audioClock.ts ticks Strudel from a looping silent `AudioBufferSourceNode`'s native `onPositionChanged` (interval 10 ms), delivered via the library's event dispatcher (CallInvoker, same path as `scheduleOnRN`); no JS on the audio thread in a normal pattern any more. Switches live. Pixel: synth demo 29-32% load / 0-2 over-budget callbacks vs 42% / 36 with the JS clock; screen off: worst callback 89% vs 431%, 1 s `audioSleep` 1002-1034 ms; plays through lock with no problems.
- **`reverbIrCache` (on):** reverbGuard.ts builds the convolver itself and takes generated IRs from reverbIr.ts's LRU cache (port of reverbGen, Apache-2.0) instead of regenerating per orbit (every pattern start, since `resetGlobalEffects()` drops orbits) and per `.roomsize`/`.roomlp` change. User IRs (`.ir()`) still go through superdough.
- **`fdnReverb` (on since 2026-09-27):** `.room()` becomes a C++ 8-line feedback delay network (`fdnReverbProcessor.ts` is the spec, kernel id 11, bit-exact in the parity harness). Cost is independent of length, so `.roomsize` is uncapped. Level is calibrated analytically to the Web Audio spec's normalized convolver (impulse energy within 0.4 dB, RT60 exact; emulator steady-noise probe -15.47 dB vs -15.45 predicted). Pixel: `.room(0.6)` 41% load / 3 over-budget callbacks in 8 s vs 78% / 625 with convolution (convolution was audibly overloading the phone); `.roomsize(4)` 37% / 1 vs 64% / 390; kernel 155-190 us/block regardless of length. Judged same-or-better by ear. Takes effect at the next pattern start.
- **Finding: the mobile convolution reverb is LOUDER than a browser, not quieter.** RNAA's `ConvolverNode` normalization is the spec formula (within ~1 dB: its `GAIN_CALIBRATION = -58` dB, no 44100/sr factor), so reverbGuard.ts's `WET_GAIN = 2.5` (+8 dB) makes it about +8.7 dB over a browser at the same decay, about +3.5 dB at the default roomsize once the 0.6 s cap is included. So the FDN (browser level) will sound a bit quieter than today's mobile reverb; compare against web-demo, and consider lowering `WET_GAIN`.
- **`crackleCache` (on):** re-registers superdough's `crackle` sound (identical voice) with a pool of 4 buffers per density played from a random offset, instead of a new 2 s `Math.random()` buffer per note. Pixel: 1.4-3.5 ms JS per note vs 19 ms; sounds the same. Other noises were already cached by superdough.
- **Not built, on purpose:** removing the pass-through channel splitter/merger (created once per orbit, not per voice: a few µs per block) and rebuilding djf/lfo/envelope from built-in nodes (already C++ kernels; no real saving, would change the sound).
- **Removed dead code (2026-09-27):** `liveCrush.ts` (the original spike), `dsp/crush.ts`/`dsp/ladder.ts` (pre-render-plan renderers; attribution moved into the processors), unused benchmark helpers, and the `react-native-reanimated` dependency (only liveCrush used it; the worklets Babel plugin comes from `react-native-worklets` via babel-preset-expo). Android rebuild OK; `runShaperComparison` 13/13 PASS on the Pixel afterwards. `dsp/compressor.ts`/`dsp/types.ts` stay (compressor test reference). Older sections of this file still mention liveCrush/SharedValue as history.
- **Open:** the plain synth demo (sawtooth + cutoff) measured ~30% audio load on the Pixel, high for so little DSP; not yet investigated.
- Gotchas found: RNAA copies the whole AudioBuffer on every `source.buffer = ...` (cheap natively, ~0.4 ms for 2 s); plain `setTimeout` never fires in the app on the **headless** emulator (no vsync), so emulator test code must wait with `audioSleep`. The iOS compile of the new C++ (render timing, fdnReverb) is unverified (no iOS CI builds).

**Open on Android:** faint random "blips" were heard while on Bluetooth (A2DP) headphones; being isolated by testing the phone speaker. Screen-lock/background audio behavior on Android is untested.

## Status (as of this handoff, 2026-09-22)

**`src/audio/README.md` is the actual source of truth for what's built vs.
confirmed working on-device — read that, not just this summary, before
picking up testing or further porting.**

**Update (2026-09-24) — the whole demo-app checklist is now confirmed
working on-device.** Every shim-built processor/node in
`src/audio/README.md` is checked off — `src/audio/README.md`'s "Shim-built:
implemented, parity-tested... NOT yet device-tested" section (previously
the bulk of the open work) is now empty. Along the way: sample playback
(`context.decodeAudioData()` + `createBufferSource()`) turned out to work
**natively, with zero shim code needed** — real Strudel/superdough usage
is mostly sample-based (`s("bd sn")` style), not synth-based, so this was
the single largest unknown standing between the shim and a real pattern
actually playing, and it resolved favorably. `LiveAudioParam` gained real
automation methods (`setValueAtTime`/ramps/`cancelScheduledValues`),
confirmed necessary by reading superdough's own `getParamADSR` usage, and
two real bugs surfaced and got fixed getting there (a missing `'worklet'`
directive crashed the app; a read-modify-write race collapsed automation
schedules to their last event only) — both documented in full in the
"LiveAudioParam needed real automation methods" section above. Remaining
known gaps: the 4 unported processors (wavetable/byte-beat/generic/
phase-vocoder, see README.md), the `instanceof AudioParam` pooling-
detection gap, unverified `WeakRef`/Hermes support for pooling, and one
unreproduced on-device crash with no captured diagnostic data yet. Real
Strudel/superdough integration itself (installing the actual `@strudel/*`
packages, wiring `installWebAudioShim()`/`installFeedbackDelay()`,
getting a real pattern string to parse and play) has not been started.
Everything below this note in this section is the older, more pessimistic
2026-09-22 snapshot (registry
statuses especially are stale — most of what's listed as "not yet
device-tested" here has since been confirmed, see README.md) — kept for
history, not current status.
- Repo scaffolded (`npx create-expo-app`, TypeScript template), `react-native-audio-api@^0.13.5`, `react-native-worklets@0.10.1`, and `react-native-reanimated@4.5.1` installed as normal dependencies with their Expo config plugins (`iosBackgroundMode` defaults to `true` — no manual Info.plist work needed, unlike the Capacitor version; Reanimated's babel plugin is auto-configured by `babel-preset-expo`, no `babel.config.js` needed).
- GitHub repo split: old Capacitor prototype renamed to `wwrinkle/Sound_Walk_capacitor`; this rewrite pushed to a newly-created `wwrinkle/Sound_Walk` (both private). Local `origin` points at the new one.
- `src/audio/dsp/types.ts`, `crush.ts`, `ladder.ts`, `compressor.ts` — one-shot-renderer-shaped DSP ports, written for the now-superseded pre-render plan (see "The chosen architecture" above). Superseded in shape by `src/audio/worklets/processors/*.ts` (see below), kept only as reusable math reference — not deleted, but not what the shim uses.
- `src/audio/worklets/liveCrush.ts` — the original reference real-time worklet implementation. **Confirmed working through a real screen-lock test on-device.**
- `src/audio/worklets/webAudioShim.ts` — the `AudioWorkletNode`-shaped shim, matching superdough's `getWorklet()` contract exactly. Now supports both effect-style (`WorkletProcessingNode`) and source-style (`WorkletSourceNode`, auto-`.start()`ed) processors via a `kind` field per module, `.port.postMessage` via a SharedValue-backed mailbox, and `processorOptions` reaching `createState()`. The constructor returns the real constructed node (not `this`) with a `Symbol.hasInstance` override so `instanceof AudioWorkletNode` still works — see the file's header comment for why. Registry: `crush-processor`, `ladder-processor` (**both confirmed working on-device**, audibly, crash-free), plus `coarse-processor`, `shape-processor`, `distort-processor`, `lfo-processor`, `envelope-processor`, `transient-processor`, `pulse-oscillator`, `supersaw-oscillator` (all built + parity-tested, **not yet device-tested** — see checklist). **Read the section above before touching this.**
- `src/audio/worklets/compressorNode.ts` (`DynamicsCompressorNode`) — built, not device-tested yet.
- `src/audio/worklets/feedbackDelay.ts` (`FeedbackDelayNode`) + `src/audio/worklets/processors/feedbackDelayProcessor.ts` — **rewritten 2026-09-23, confirmed working on-device 2026-09-24.** The original DelayNode-subclass + graph-cycle version was device-tested and found silently non-functional (no repeats at all) — see "The native graph rejects cycles" section above for why. Now a from-scratch real-time delay line (own circular buffer, no graph cycle), plus needed the "No tail-time" fix (keep an upstream source scheduled for the tail) — see that section. Produces a full decaying repeat train matching the real Web Audio reference.
- Jest configured (`jest.config.js`, extends `jest-expo`'s preset with an added `.mjs` transform — the preset only handles `.ts`/`.tsx` by default, which broke importing superdough's real `.mjs` source for parity tests; `jest.setup.js` fakes `AudioWorkletProcessor`/`registerProcessor`/`sampleRate`/`currentTime` as globals). Every processor except the compressor and feedback-delay (no upstream to compare against for either — compressor's test checks the per-block port matches the whole-buffer `dsp/compressor.ts` version it was re-expressed from, feedback-delay's test verifies its impulse response) has a parity test against superdough's actual unmodified processor class. `npm test` runs all of them (12 suites, 43 tests as of this handoff).
- `App.tsx` — a Web Audio API demo harness (not the real app, still deferred), one button per node/processor built so far (16 playable + 4 disabled placeholders for unported processors, see `src/audio/README.md`), labeled native (`react-native-audio-api`'s own) vs. built here (this shim). `web-demo/` mirrors the same 20 entries.
- `web-demo/` — a separate, local-only (not deployed) Vite + TS web app mirroring `App.tsx`'s demo list exactly, using the *real* browser Web Audio API — for worklet-based effects, superdough's actual processor classes copied verbatim into `web-demo/public/worklets/superdough-processors.js` and loaded as genuine `AudioWorkletProcessor`s. Lets you A/B listen to the shim's output against the real reference implementation. `cd web-demo && npm install && npm run dev`.
- `.github/workflows/ios-sideload-build.yml` + `scripts/{fetch-ipa,fetch-sideloader,sideload-install}.sh` (+ matching `npm run` scripts) — unsigned iOS build via a GitHub Actions macOS runner, signed/installed locally via `Dadoum/Sideloader`'s CLI over USB. No Apple Developer account or EAS needed; this machine is Linux, no local Xcode. Mirrors `Sound_Walk_capacitor/scripts/` exactly. Two gotchas hit and fixed here, worth knowing if this workflow needs touching again: `ls *.xcworkspace` lists the bundle's *contents* (it's a directory) not its own name — use `ls -d`; and the workspace's `xcodebuild -list` schemes array includes shared schemes from individual CocoaPods/Expo-module targets (e.g. `EXConstants`) — don't pick "first non-Pods entry," derive the scheme from the workspace's own name instead.
- Device diagnostics on this (Linux) machine: `pymobiledevice3` is installed and works for both crash log retrieval (`pymobiledevice3 crash ls` / `crash pull . -m "<AppName>.*"`) and live syslog (`pymobiledevice3 syslog live --process-name <AppName>` — note the flag is `--process-name`, not `--process`). Used this session to diagnose the worklet crash above without a Mac.

**Not started — see `src/audio/README.md` for full detail and reasoning:**
- On-device confirmation for everything ported after crush/ladder (8 processors + compressor + feedback-delay) — built, parity-tested, never run on real hardware. This is the immediate next step.
- `wavetable-oscillator-processor` — blocked on a real gap, not just undone: needs external wavetable sample data this project doesn't source yet, plus ~18 phase-warp modes.
- `byte-beat-processor` / `generic-processor` — both rely on `new Function(...)` (dynamic code eval) in the original, which Hermes likely doesn't support reliably. Would need a real expression interpreter to replace it, not a port. `generic-processor` additionally pulls in a whole separate synthesis system (`@kabelsalat/lib`).
- `phase-vocoder-processor` — FFT-based (needs `fft.js` + an overlap-add framework), a substantial DSP subsystem on its own. Not architecturally blocked, just not attempted this pass.
- Stress-testing under heavier per-block DSP load than ladder.
- Building an actual debug app (screens, zone logic, etc.) — still deferred until the compatibility layer is done. Don't start this yet. (`App.tsx`'s demo harness is a narrower, explicitly-scoped exception for exercising built APIs, not the real app.)
- Real Strudel pattern integration (mini-notation parser + scheduler) — not started, deliberately out of scope for this pass. Everything above is "the compat layer Strudel would need," not Strudel itself. `installWebAudioShim()` (the `globalThis.AudioWorkletNode = ...` + `addModule` stub step) is written but never called — only matters once this starts.
  - **Install-order gotcha to get right when this starts**: superdough's own real `feedbackdelay.mjs` does the exact same `BaseAudioContext.prototype.createFeedbackDelay = ...` prototype patch that `installFeedbackDelay()` does, but with its native-DelayNode graph-cycle version — the one confirmed broken on react-native-audio-api (see "The native graph rejects cycles" above). Whichever patch runs *last* wins. If superdough's real modules get imported/evaluated and `installFeedbackDelay()` is called *before* that, superdough's own broken patch will silently clobber ours with no error — same single-tap-only symptom, but now with no obvious cause since our fix would still be sitting right there in the codebase, just not actually wired up. `installFeedbackDelay()` must run *after* superdough's own module evaluation, not before or alongside it. Worth a deliberate check (e.g. asserting `BaseAudioContext.prototype.createFeedbackDelay` still points at our `FeedbackDelayNode` right before first use) rather than trusting import order to stay correct as the integration code evolves.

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
