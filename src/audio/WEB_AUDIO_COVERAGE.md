# Web Audio API coverage on React Native

What this table checks: every piece of the standard Web Audio API, plus the
superdough-specific pieces (worklet processors and context extensions), with
how each is provided on react-native-audio-api (RNAA, `^0.13.5` + our patch) in
this project. Checked against the installed sources on 2026-09-27
(`node_modules/react-native-audio-api/src/core/*.ts`, `node_modules/superdough/*.mjs`,
`node_modules/@strudel/webaudio/*.mjs`, `src/audio/**`). `README.md` in this
folder has the on-device test history; `CLAUDE.md` explains why each shim exists.

Column key:

- **Covered?** Yes / Partial / No. Partial means it exists but with a
  documented gap (noted in the "How" column).
- **How**:
  - *RNAA*: react-native-audio-api provides it as is.
  - *RNAA (patched)*: provided by RNAA, but relies on a fix in
    `patches/react-native-audio-api+0.13.5.patch`.
  - *Shim JS*: our own JS/TS (polyfill, alias, wrapper, or a JS worklet running on the audio thread).
  - *Shim, native nodes*: our shim builds it from RNAA's built-in native nodes (no JS per audio block).
  - *Shim, native C++*: our shim runs one of our C++ kernels (`SoundWalkKernels.cpp`) inside a patched RNAA node (no JS per audio block).
- **Strudel?** Yes = reached by normal patterns. Opt-in = only by a niche
  feature (audio device selection, `.scope()`/`.analyze()` visualizations,
  offline render/export, `dough()`). No = never referenced.
- **Savings left?** Whether real per-block audio-thread CPU (or notable
  JS-thread cost) could still be saved. "—" = nothing meaningful. Savings
  already built (all confirmed on a Pixel 10) are marked **Done** with their runtime switch
  (`src/audio/optimizations.ts`, "CPU savings (A/B)" panel in the demo app).

Percentages are at the bottom.

## Standard Web Audio API

### BaseAudioContext

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `BaseAudioContext` (global class) | Yes | RNAA, exposed as a global by `rnGlobalPolyfills.ts` | [BaseAudioContext.ts](../../node_modules/react-native-audio-api/src/core/BaseAudioContext.ts), [rnGlobalPolyfills.ts:169](rnGlobalPolyfills.ts#L169) | Yes | — |
| `destination` | Yes | RNAA | [BaseAudioContext.ts](../../node_modules/react-native-audio-api/src/core/BaseAudioContext.ts) | Yes | — |
| `sampleRate` | Yes | RNAA | [BaseAudioContext.ts](../../node_modules/react-native-audio-api/src/core/BaseAudioContext.ts) | Yes | — |
| `currentTime` | Yes | RNAA | [BaseAudioContext.ts](../../node_modules/react-native-audio-api/src/core/BaseAudioContext.ts) | Yes | — |
| `state` | Yes | RNAA | [BaseAudioContext.ts](../../node_modules/react-native-audio-api/src/core/BaseAudioContext.ts) | No | — |
| `onstatechange` | No | — | — | No | — |
| `listener` (`AudioListener`) | No | — | — | No | — |
| `audioWorklet` | Partial | Shim JS: `addModule` is a stub; processors come from our TS/C++ registry, not loaded code | [webAudioShim.ts:300](worklets/webAudioShim.ts#L300) | Yes | — |
| `createAnalyser()` | Yes | RNAA | [BaseAudioContext.ts](../../node_modules/react-native-audio-api/src/core/BaseAudioContext.ts) | Opt-in | — |
| `createBiquadFilter()` | Yes | RNAA + shim wrapper (explicit stereo, fixes fan-out corruption) | [webAudioShim.ts:304](worklets/webAudioShim.ts#L304) | Yes | — |
| `createBuffer()` | Yes | RNAA | [BaseAudioContext.ts](../../node_modules/react-native-audio-api/src/core/BaseAudioContext.ts) | Yes | — |
| `createBufferSource()` | Yes | RNAA | [BaseAudioContext.ts](../../node_modules/react-native-audio-api/src/core/BaseAudioContext.ts) | Yes | — |
| `createChannelMerger()` | No | — (Strudel uses the constructor, see below) | — | No | — |
| `createChannelSplitter()` | No | — | — | No | — |
| `createConstantSource()` | Yes | RNAA | [BaseAudioContext.ts](../../node_modules/react-native-audio-api/src/core/BaseAudioContext.ts) | No | — |
| `createConvolver()` | Yes | RNAA (patched); guarded by `reverbGuard.ts` | [ConvolverNode.ts](../../node_modules/react-native-audio-api/src/core/ConvolverNode.ts), [reverbGuard.ts:140](worklets/reverbGuard.ts#L140), [patch](../../patches/react-native-audio-api+0.13.5.patch) | Yes | Done: see ConvolverNode |
| `createDelay()` | Yes | RNAA + shim wrapper (explicit stereo) | [webAudioShim.ts:307](worklets/webAudioShim.ts#L307) | No | — |
| `createDynamicsCompressor()` | No | — (Strudel uses the constructor) | — | No | — |
| `createGain()` | Yes | RNAA + shim wrapper (explicit stereo) | [webAudioShim.ts:303](worklets/webAudioShim.ts#L303) | Yes | — |
| `createIIRFilter()` | Yes | RNAA | [BaseAudioContext.ts](../../node_modules/react-native-audio-api/src/core/BaseAudioContext.ts) | No | — |
| `createOscillator()` | Yes | RNAA | [BaseAudioContext.ts](../../node_modules/react-native-audio-api/src/core/BaseAudioContext.ts) | Yes | — |
| `createPanner()` | No | — | — | No | — |
| `createPeriodicWave()` | Yes | RNAA | [BaseAudioContext.ts](../../node_modules/react-native-audio-api/src/core/BaseAudioContext.ts) | Yes | — |
| `createScriptProcessor()` (deprecated) | No | — | — | No | — |
| `createStereoPanner()` | Yes | RNAA + shim wrapper (explicit stereo) | [webAudioShim.ts:305](worklets/webAudioShim.ts#L305) | Yes | — |
| `createWaveShaper()` | Yes | RNAA + shim wrapper (explicit stereo) | [webAudioShim.ts:306](worklets/webAudioShim.ts#L306) | No | — |
| `decodeAudioData()` | Yes | RNAA | [BaseAudioContext.ts](../../node_modules/react-native-audio-api/src/core/BaseAudioContext.ts) | Yes | — |

### AudioContext

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `AudioContext` constructor | Partial | RNAA; only the `sampleRate` option (no `latencyHint`, no `sinkId`). Global via `rnGlobalPolyfills.ts` | [AudioContext.ts](../../node_modules/react-native-audio-api/src/core/AudioContext.ts), [rnGlobalPolyfills.ts:191](rnGlobalPolyfills.ts#L191) | Yes | — |
| `baseLatency` | No | — | — | No | — |
| `outputLatency` | No | — | — | No | — |
| `getOutputTimestamp()` | No | — | — | No | — |
| `resume()` | Yes | RNAA | [AudioContext.ts](../../node_modules/react-native-audio-api/src/core/AudioContext.ts) | Yes | — |
| `suspend()` | Yes | RNAA | [AudioContext.ts](../../node_modules/react-native-audio-api/src/core/AudioContext.ts) | No | — |
| `close()` | Yes | RNAA | [AudioContext.ts](../../node_modules/react-native-audio-api/src/core/AudioContext.ts) | Opt-in (offline render) | — |
| `sinkId` | No | — | — | Opt-in (device selection) | — |
| `setSinkId()` | No | — | — | Opt-in (device selection) | — |
| `onsinkchange` | No | — | — | No | — |
| `createMediaElementSource()` | Partial | RNAA, but takes RNAA's own `Audio` element, not an HTML `<audio>` | [AudioContext.ts](../../node_modules/react-native-audio-api/src/core/AudioContext.ts) | No | — |
| `createMediaStreamSource()` | No | — (RNAA has `AudioRecorder`/`RecorderAdapterNode` instead) | — | No | — |
| `createMediaStreamTrackSource()` | No | — | — | No | — |
| `createMediaStreamDestination()` | No | — | — | No | — |

### OfflineAudioContext

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `OfflineAudioContext` constructor | Yes | RNAA, global via `rnGlobalPolyfills.ts` (`CompatOfflineAudioContext`) | [OfflineAudioContext.ts](../../node_modules/react-native-audio-api/src/core/OfflineAudioContext.ts), [rnGlobalPolyfills.ts:87](rnGlobalPolyfills.ts#L87) | Yes | — |
| `startRendering()` | Yes | RNAA | [OfflineAudioContext.ts](../../node_modules/react-native-audio-api/src/core/OfflineAudioContext.ts) | Yes | — |
| `oncomplete` / `OfflineAudioCompletionEvent` | Yes | Shim JS (`CompatOfflineAudioContext` fires it; RNAA only resolves the promise) | [rnGlobalPolyfills.ts:87](rnGlobalPolyfills.ts#L87) | Yes | — |
| `length` | No | — | — | No | — |
| `suspend()` / `resume()` | Yes | RNAA | [OfflineAudioContext.ts](../../node_modules/react-native-audio-api/src/core/OfflineAudioContext.ts) | No | — |

### AudioNode

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `AudioNode` (global class, `instanceof`) | Yes | RNAA, global via `rnGlobalPolyfills.ts` | [AudioNode.ts](../../node_modules/react-native-audio-api/src/core/AudioNode.ts), [rnGlobalPolyfills.ts:212](rnGlobalPolyfills.ts#L212) | Yes | — |
| `context` | Yes | RNAA | [AudioNode.ts](../../node_modules/react-native-audio-api/src/core/AudioNode.ts) | Yes | — |
| `numberOfInputs` / `numberOfOutputs` | Yes | RNAA (read-only) | [AudioNode.ts](../../node_modules/react-native-audio-api/src/core/AudioNode.ts) | Yes | — |
| `channelCount` | Partial | RNAA; read-only after construction (set via constructor options) | [AudioNode.ts](../../node_modules/react-native-audio-api/src/core/AudioNode.ts) | Yes | — |
| `channelCountMode` | Partial | RNAA; read-only after construction. Shim forces `explicit` on every node superdough creates | [AudioNode.ts](../../node_modules/react-native-audio-api/src/core/AudioNode.ts), [rnGlobalPolyfills.ts:127](rnGlobalPolyfills.ts#L127), [webAudioShim.ts:291](worklets/webAudioShim.ts#L291) | Yes | — |
| `channelInterpretation` | Partial | RNAA; read-only after construction | [AudioNode.ts](../../node_modules/react-native-audio-api/src/core/AudioNode.ts) | No | — |
| `connect(node)` | Yes | RNAA; silently drops cycles and duplicate edges (no error) | [AudioNode.ts](../../node_modules/react-native-audio-api/src/core/AudioNode.ts) | Yes | — |
| `connect(node, output, input)` | Partial | RNAA ignores the index arguments; fine for our stereo-only routing | [AudioNode.ts](../../node_modules/react-native-audio-api/src/core/AudioNode.ts) | Yes | — |
| `connect(audioParam)` | Yes | RNAA | [AudioNode.ts](../../node_modules/react-native-audio-api/src/core/AudioNode.ts) | Yes | — |
| `disconnect()` (all forms) | Yes | RNAA (patched: releases AudioParam inputs, fixes a dangling pointer crash) | [AudioNode.ts](../../node_modules/react-native-audio-api/src/core/AudioNode.ts), [patch](../../patches/react-native-audio-api+0.13.5.patch) | Yes | — |

### AudioParam

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `AudioParam` (global class, `instanceof`) | Yes | RNAA, global + `Symbol.hasInstance` so our `LiveAudioParam` passes (`rnGlobalPolyfills.ts`) | [AudioParam.ts](../../node_modules/react-native-audio-api/src/core/AudioParam.ts), [rnGlobalPolyfills.ts:237](rnGlobalPolyfills.ts#L237), [rnGlobalPolyfills.ts:258](rnGlobalPolyfills.ts#L258) | Yes | — |
| `value` | Yes | RNAA | [AudioParam.ts](../../node_modules/react-native-audio-api/src/core/AudioParam.ts) | Yes | — |
| `defaultValue` / `minValue` / `maxValue` | Yes | RNAA | [AudioParam.ts](../../node_modules/react-native-audio-api/src/core/AudioParam.ts) | No | — |
| `automationRate` | No | — (always a-rate for native params, k-rate for worklet params) | — | No | — |
| `setValueAtTime()` | Yes | RNAA | [AudioParam.ts](../../node_modules/react-native-audio-api/src/core/AudioParam.ts) | Yes | — |
| `linearRampToValueAtTime()` | Yes | RNAA | [AudioParam.ts](../../node_modules/react-native-audio-api/src/core/AudioParam.ts) | Yes | — |
| `exponentialRampToValueAtTime()` | Yes | RNAA | [AudioParam.ts](../../node_modules/react-native-audio-api/src/core/AudioParam.ts) | Yes | — |
| `setTargetAtTime()` | Yes | RNAA | [AudioParam.ts](../../node_modules/react-native-audio-api/src/core/AudioParam.ts) | No | — |
| `setValueCurveAtTime()` | Yes | RNAA | [AudioParam.ts](../../node_modules/react-native-audio-api/src/core/AudioParam.ts) | No | — |
| `cancelScheduledValues()` | Yes | RNAA | [AudioParam.ts](../../node_modules/react-native-audio-api/src/core/AudioParam.ts) | Yes | — |
| `cancelAndHoldAtTime()` | Yes | RNAA | [AudioParam.ts](../../node_modules/react-native-audio-api/src/core/AudioParam.ts) | No (superdough emulates it) | — |

### AudioScheduledSourceNode

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `AudioScheduledSourceNode` (global class) | Yes | RNAA, global via `rnGlobalPolyfills.ts` | [AudioScheduledSourceNode.ts](../../node_modules/react-native-audio-api/src/core/AudioScheduledSourceNode.ts), [rnGlobalPolyfills.ts:213](rnGlobalPolyfills.ts#L213) | Yes | — |
| `start()` | Yes | RNAA | [AudioScheduledSourceNode.ts](../../node_modules/react-native-audio-api/src/core/AudioScheduledSourceNode.ts) | Yes | — |
| `stop()` | Yes | RNAA | [AudioScheduledSourceNode.ts](../../node_modules/react-native-audio-api/src/core/AudioScheduledSourceNode.ts) | Yes | — |
| `onended` | Yes | Shim JS: aliases to RNAA's `onEnded` (without it no node was ever released) | [rnGlobalPolyfills.ts:297](rnGlobalPolyfills.ts#L297) | Yes | — |

### AudioBuffer

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `AudioBuffer` constructor | Yes | RNAA | [AudioBuffer.ts](../../node_modules/react-native-audio-api/src/core/AudioBuffer.ts) | No | — |
| `sampleRate` / `length` / `duration` / `numberOfChannels` | Yes | RNAA | [AudioBuffer.ts](../../node_modules/react-native-audio-api/src/core/AudioBuffer.ts) | Yes | — |
| `getChannelData()` | Yes | RNAA (live shared memory, no copy) | [AudioBuffer.ts](../../node_modules/react-native-audio-api/src/core/AudioBuffer.ts) | Yes | — |
| `copyFromChannel()` | Yes | RNAA | [AudioBuffer.ts](../../node_modules/react-native-audio-api/src/core/AudioBuffer.ts) | No | — |
| `copyToChannel()` | Yes | RNAA | [AudioBuffer.ts](../../node_modules/react-native-audio-api/src/core/AudioBuffer.ts) | Yes (reversed samples) | — |

### AudioBufferSourceNode

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `buffer` | Yes | RNAA | [AudioBufferSourceNode.ts](../../node_modules/react-native-audio-api/src/core/AudioBufferSourceNode.ts) | Yes | — |
| `playbackRate` | Yes | RNAA | [AudioBufferSourceNode.ts](../../node_modules/react-native-audio-api/src/core/AudioBufferSourceNode.ts) | Yes | — |
| `detune` | Yes | RNAA | [AudioBufferSourceNode.ts](../../node_modules/react-native-audio-api/src/core/AudioBufferSourceNode.ts) | Yes | — |
| `loop` / `loopStart` / `loopEnd` | Yes | RNAA | [AudioBufferSourceNode.ts](../../node_modules/react-native-audio-api/src/core/AudioBufferSourceNode.ts) | Yes | — |
| `start(when, offset, duration)` | Yes | RNAA | [AudioBufferSourceNode.ts](../../node_modules/react-native-audio-api/src/core/AudioBufferSourceNode.ts) | Yes | — |

### OscillatorNode and PeriodicWave

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `OscillatorNode.frequency` | Yes | RNAA | [OscillatorNode.ts](../../node_modules/react-native-audio-api/src/core/OscillatorNode.ts) | Yes | — |
| `OscillatorNode.detune` | Yes | RNAA | [OscillatorNode.ts](../../node_modules/react-native-audio-api/src/core/OscillatorNode.ts) | Yes | — |
| `OscillatorNode.type` | Yes | RNAA | [OscillatorNode.ts](../../node_modules/react-native-audio-api/src/core/OscillatorNode.ts) | Yes | — |
| `OscillatorNode.setPeriodicWave()` | Yes | RNAA | [OscillatorNode.ts](../../node_modules/react-native-audio-api/src/core/OscillatorNode.ts) | Yes | — |
| `PeriodicWave` (constructor / `disableNormalization`) | Yes | RNAA | [PeriodicWave.ts](../../node_modules/react-native-audio-api/src/core/PeriodicWave.ts) | Yes (via `createPeriodicWave`) | — |

### GainNode, StereoPannerNode, ConstantSourceNode, DelayNode

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `GainNode` constructor (`new GainNode`) | Yes | RNAA, global is our explicit-stereo subclass | [GainNode.ts](../../node_modules/react-native-audio-api/src/core/GainNode.ts), [rnGlobalPolyfills.ts:127](rnGlobalPolyfills.ts#L127) | Yes | — |
| `GainNode.gain` | Yes | RNAA | [GainNode.ts](../../node_modules/react-native-audio-api/src/core/GainNode.ts) | Yes | — |
| `StereoPannerNode` constructor | Yes | RNAA, global is our explicit-stereo subclass | [StereoPannerNode.ts](../../node_modules/react-native-audio-api/src/core/StereoPannerNode.ts), [rnGlobalPolyfills.ts:134](rnGlobalPolyfills.ts#L134) | Yes | — |
| `StereoPannerNode.pan` | Yes | RNAA | [StereoPannerNode.ts](../../node_modules/react-native-audio-api/src/core/StereoPannerNode.ts) | Yes | — |
| `ConstantSourceNode` constructor | Yes | RNAA, global via `rnGlobalPolyfills.ts` | [ConstantSourceNode.ts](../../node_modules/react-native-audio-api/src/core/ConstantSourceNode.ts), [rnGlobalPolyfills.ts:133](rnGlobalPolyfills.ts#L133) | Yes | — |
| `ConstantSourceNode.offset` | Yes | RNAA | [ConstantSourceNode.ts](../../node_modules/react-native-audio-api/src/core/ConstantSourceNode.ts) | Yes | — |
| `DelayNode` constructor / `delayTime` | Yes | RNAA. Feedback via graph cycles is impossible (cycles are dropped); see `createFeedbackDelay` below | [DelayNode.ts](../../node_modules/react-native-audio-api/src/core/DelayNode.ts) | No (superdough's subclass is replaced by ours) | — |

### BiquadFilterNode and IIRFilterNode

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `BiquadFilterNode.type` | Yes | RNAA | [BiquadFilterNode.ts](../../node_modules/react-native-audio-api/src/core/BiquadFilterNode.ts) | Yes | — |
| `BiquadFilterNode.frequency` | Yes | RNAA | [BiquadFilterNode.ts](../../node_modules/react-native-audio-api/src/core/BiquadFilterNode.ts) | Yes | — |
| `BiquadFilterNode.Q` | Yes | RNAA | [BiquadFilterNode.ts](../../node_modules/react-native-audio-api/src/core/BiquadFilterNode.ts) | Yes | — |
| `BiquadFilterNode.detune` | Yes | RNAA | [BiquadFilterNode.ts](../../node_modules/react-native-audio-api/src/core/BiquadFilterNode.ts) | No | — |
| `BiquadFilterNode.gain` | Yes | RNAA | [BiquadFilterNode.ts](../../node_modules/react-native-audio-api/src/core/BiquadFilterNode.ts) | No | — |
| `BiquadFilterNode.getFrequencyResponse()` | Yes | RNAA | [BiquadFilterNode.ts](../../node_modules/react-native-audio-api/src/core/BiquadFilterNode.ts) | No | — |
| `IIRFilterNode` (constructor, `getFrequencyResponse()`) | Yes | RNAA | [IIRFilterNode.ts](../../node_modules/react-native-audio-api/src/core/IIRFilterNode.ts) | No | — |

### ConvolverNode

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `ConvolverNode.buffer` | Partial | RNAA (patched) + `reverbGuard.ts`: output connected only once the IR is set (else SIGSEGV); live IR swaps still race upstream | [ConvolverNode.ts](../../node_modules/react-native-audio-api/src/core/ConvolverNode.ts), [reverbGuard.ts:140](worklets/reverbGuard.ts#L140), [patch](../../patches/react-native-audio-api+0.13.5.patch) | Yes (`.room()`) | **Done** (two switches). `fdnReverb` (on by default since 2026-09-27): `.room()` uses a C++ feedback-delay-network reverb instead ([SoundWalkKernels.cpp:592](../../node_modules/react-native-audio-api/common/cpp/audioapi/dsp/SoundWalkKernels.cpp#L592), [reverbGuard.ts:102](worklets/reverbGuard.ts#L102)); cost independent of length, so uncapped. `reverbIrCache` (on): generated IRs are cached instead of regenerated per orbit/param change ([reverbIr.ts](worklets/reverbIr.ts)). |
| `ConvolverNode.normalize` | Yes | RNAA (output is quieter than browsers; `reverbGuard.ts` adds makeup gain) | [ConvolverNode.ts](../../node_modules/react-native-audio-api/src/core/ConvolverNode.ts), [reverbGuard.ts:140](worklets/reverbGuard.ts#L140) | Yes | — |

### WaveShaperNode

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `WaveShaperNode` constructor | Partial | RNAA, global is our explicit-stereo subclass. A `curve` passed in constructor options is ignored | [WaveShaperNode.ts](../../node_modules/react-native-audio-api/src/core/WaveShaperNode.ts), [rnGlobalPolyfills.ts:140](rnGlobalPolyfills.ts#L140) | Yes | — |
| `WaveShaperNode.curve` | Partial | RNAA; can only be set once per node; input clamped to [-1, 1] | [WaveShaperNode.ts](../../node_modules/react-native-audio-api/src/core/WaveShaperNode.ts) | Yes | — |
| `WaveShaperNode.oversample` | Yes | RNAA | [WaveShaperNode.ts](../../node_modules/react-native-audio-api/src/core/WaveShaperNode.ts) | No | — |

### AnalyserNode

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `fftSize` / `frequencyBinCount` | Yes | RNAA | [AnalyserNode.ts](../../node_modules/react-native-audio-api/src/core/AnalyserNode.ts) | Opt-in | — |
| `smoothingTimeConstant` | Yes | RNAA | [AnalyserNode.ts](../../node_modules/react-native-audio-api/src/core/AnalyserNode.ts) | Opt-in | — |
| `minDecibels` / `maxDecibels` | Yes | RNAA | [AnalyserNode.ts](../../node_modules/react-native-audio-api/src/core/AnalyserNode.ts) | No | — |
| `getFloatTimeDomainData()` | Yes | RNAA | [AnalyserNode.ts](../../node_modules/react-native-audio-api/src/core/AnalyserNode.ts) | Opt-in | — |
| `getFloatFrequencyData()` | Yes | RNAA | [AnalyserNode.ts](../../node_modules/react-native-audio-api/src/core/AnalyserNode.ts) | Opt-in | — |
| `getByteTimeDomainData()` / `getByteFrequencyData()` | Yes | RNAA | [AnalyserNode.ts](../../node_modules/react-native-audio-api/src/core/AnalyserNode.ts) | No | — |

### DynamicsCompressorNode

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `DynamicsCompressorNode` constructor | Yes | Shim, native C++ (`compressorNode.ts`, compressor kernel; JS worklet fallback) | [compressorNode.ts:35](worklets/compressorNode.ts#L35), [SoundWalkKernels.cpp:259](../../node_modules/react-native-audio-api/common/cpp/audioapi/dsp/SoundWalkKernels.cpp#L259), [rnGlobalPolyfills.ts:146](rnGlobalPolyfills.ts#L146) | Yes (`.compressor()`) | — |
| `threshold` / `knee` / `ratio` / `attack` / `release` | Yes | Shim JS params (`LiveAudioParam`), read by the C++ kernel | [compressorNode.ts:36](worklets/compressorNode.ts#L36), [liveAudioParam.ts:160](worklets/liveAudioParam.ts#L160) | Yes | — |
| `reduction` | No | — | — | No | — |

### ChannelMergerNode and ChannelSplitterNode

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `ChannelMergerNode` constructor | Partial | Shim, native nodes: pass-through `GainNode` (stereo only, no per-channel routing) | [channelRoutingNodes.ts:52](worklets/channelRoutingNodes.ts#L52), [rnGlobalPolyfills.ts:106](rnGlobalPolyfills.ts#L106) | Yes (once) | Not worth it: superdough creates the merger once and a splitter once per orbit (not per voice), so dropping them saves two pass-through gain nodes, a few µs per block. |
| `ChannelSplitterNode` constructor | Partial | Shim, native nodes: pass-through `GainNode` | [channelRoutingNodes.ts:62](worklets/channelRoutingNodes.ts#L62), [rnGlobalPolyfills.ts:107](rnGlobalPolyfills.ts#L107) | Yes (once per orbit) | Same as above. |

### PannerNode and AudioListener (3D spatialization)

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `PannerNode` constructor | No | — | — | No | — |
| `PannerNode.panningModel` | No | — | — | No | — |
| `PannerNode.distanceModel` | No | — | — | No | — |
| `PannerNode.refDistance` / `maxDistance` / `rolloffFactor` | No | — | — | No | — |
| `PannerNode.coneInnerAngle` / `coneOuterAngle` / `coneOuterGain` | No | — | — | No | — |
| `PannerNode.positionX/Y/Z` | No | — | — | No | — |
| `PannerNode.orientationX/Y/Z` | No | — | — | No | — |
| `PannerNode.setPosition()` / `setOrientation()` | No | — | — | No | — |
| `AudioListener.positionX/Y/Z` | No | — | — | No | — |
| `AudioListener.forwardX/Y/Z` / `upX/Y/Z` | No | — | — | No | — |
| `AudioListener.setPosition()` / `setOrientation()` | No | — | — | No | — |

### Media stream / element nodes

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `MediaElementAudioSourceNode.mediaElement` | Partial | RNAA (its own `Audio` element) | [MediaElementAudioSourceNode.ts](../../node_modules/react-native-audio-api/src/core/MediaElementAudioSourceNode.ts) | No | — |
| `MediaStreamAudioSourceNode.mediaStream` | No | — | — | No | — |
| `MediaStreamTrackAudioSourceNode` | No | — | — | No | — |
| `MediaStreamAudioDestinationNode.stream` | No | — | — | No | — |

### ScriptProcessorNode (deprecated)

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `ScriptProcessorNode.bufferSize` | No | — | — | No | — |
| `ScriptProcessorNode.onaudioprocess` / `AudioProcessingEvent` | No | — | — | No | — |

### AudioWorklet

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `AudioWorklet.addModule()` | Partial | Shim JS stub (resolves; no code is loaded, processors come from our registry) | [webAudioShim.ts:301](worklets/webAudioShim.ts#L301) | Yes | — |
| `AudioWorkletNode` constructor (+ `processorOptions`) | Yes | Shim (`webAudioShim.ts`): C++ kernel, native-node graph, or JS worklet depending on the processor; see per-processor rows | [webAudioShim.ts:133](worklets/webAudioShim.ts#L133), [nativeKernels.ts:164](worklets/nativeKernels.ts#L164), [nativeShapers.ts:99](worklets/nativeShapers.ts#L99) | Yes | — |
| `AudioWorkletNode.parameters` | Yes | Shim JS (`LiveAudioParam` map; k-rate, not sample-accurate) | [webAudioShim.ts:133](worklets/webAudioShim.ts#L133), [liveAudioParam.ts:160](worklets/liveAudioParam.ts#L160) | Yes | — |
| `AudioWorkletNode.port` / `postMessage()` | Partial | Shim JS (mailbox read by the processor; one direction, JS to processor only) | [webAudioShim.ts:105](worklets/webAudioShim.ts#L105) | Yes (supersaw) | — |
| `AudioWorkletNode.onprocessorerror` | No | — (exceptions are caught and the block silenced) | — | No | — |
| `AudioWorkletProcessor` / `registerProcessor()` / global scope | Partial | Shim: our TS modules re-express each processor's `process()`; real processor classes cannot be loaded | [webAudioShim.ts:88](worklets/webAudioShim.ts#L88), [types.ts](worklets/types.ts) | Yes | — |
| `AudioParamDescriptor` (`parameterDescriptors`) | Yes | Shim JS (read from our processor modules) | [types.ts](worklets/types.ts) | Yes | — |

## superdough-specific pieces (not part of the standard API)

superdough registers 15 worklet processors (`worklets.mjs`), supradough adds
one more, and superdough patches three methods onto `BaseAudioContext`.

### Worklet processors

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `crush-processor` (`.crush()`) | Yes | Shim, native nodes (`WaveShaperNode` curve, `nativeShapers.ts`) | [nativeShapers.ts:99](worklets/nativeShapers.ts#L99) (JS: [crushProcessor.ts](worklets/processors/crushProcessor.ts)) | Yes | — |
| `shape-processor` (`.shape()`) | Yes | Shim, native nodes (`WaveShaperNode`) | [nativeShapers.ts:99](worklets/nativeShapers.ts#L99) (JS: [shapeProcessor.ts](worklets/processors/shapeProcessor.ts)) | Yes | — |
| `distort-processor` (`.distort()`) | Yes | Shim, native nodes (`WaveShaperNode`; clamps very hot input) | [nativeShapers.ts:99](worklets/nativeShapers.ts#L99) (JS: [distortProcessor.ts](worklets/processors/distortProcessor.ts)) | Yes | — |
| `coarse-processor` (`.coarse()`) | Yes | Shim, native C++ kernel | [SoundWalkKernels.cpp:35](../../node_modules/react-native-audio-api/common/cpp/audioapi/dsp/SoundWalkKernels.cpp#L35) (JS: [coarseProcessor.ts](worklets/processors/coarseProcessor.ts)) | Yes | — |
| `transient-processor` (`.transient()`) | Yes | Shim, native C++ kernel | [SoundWalkKernels.cpp:47](../../node_modules/react-native-audio-api/common/cpp/audioapi/dsp/SoundWalkKernels.cpp#L47) (JS: [transientProcessor.ts](worklets/processors/transientProcessor.ts)) | Yes | — |
| `djf-processor` (`.djf()`) | Yes | Shim, native C++ kernel | [SoundWalkKernels.cpp:119](../../node_modules/react-native-audio-api/common/cpp/audioapi/dsp/SoundWalkKernels.cpp#L119) (JS: [djfProcessor.ts](worklets/processors/djfProcessor.ts)) | Yes | — (already C++; a `BiquadFilterNode` would swap one native loop for another and change the sound) |
| `ladder-processor` (`.ftype('ladder')`) | Yes | Shim, native C++ kernel | [SoundWalkKernels.cpp:165](../../node_modules/react-native-audio-api/common/cpp/audioapi/dsp/SoundWalkKernels.cpp#L165) (JS: [ladderProcessor.ts](worklets/processors/ladderProcessor.ts)) | Yes | — |
| `lfo-processor` (`.tremolo()` etc.) | Partial | Shim, native C++ kernel (array-valued custom shape unsupported) | [SoundWalkKernels.cpp:340](../../node_modules/react-native-audio-api/common/cpp/audioapi/dsp/SoundWalkKernels.cpp#L340) (JS: [lfoProcessor.ts](worklets/processors/lfoProcessor.ts)) | Yes | — (already C++) |
| `envelope-processor` | Yes | Shim, native C++ kernel | [SoundWalkKernels.cpp:392](../../node_modules/react-native-audio-api/common/cpp/audioapi/dsp/SoundWalkKernels.cpp#L392) (JS: [envelopeProcessor.ts](worklets/processors/envelopeProcessor.ts)) | Yes | — (already C++) |
| `pulse-oscillator` (`s("pulse")`) | Yes | Shim, native C++ kernel | [SoundWalkKernels.cpp:458](../../node_modules/react-native-audio-api/common/cpp/audioapi/dsp/SoundWalkKernels.cpp#L458) (JS: [pulseOscillatorProcessor.ts](worklets/processors/pulseOscillatorProcessor.ts)) | Yes | — |
| `supersaw-oscillator` (`s("supersaw")`) | Partial | Shim, native C++ kernel; mono (no `outputChannelCount: [2]` in RNAA) | [SoundWalkKernels.cpp:512](../../node_modules/react-native-audio-api/common/cpp/audioapi/dsp/SoundWalkKernels.cpp#L512) (JS: [supersawOscillatorProcessor.ts](worklets/processors/supersawOscillatorProcessor.ts)) | Yes | — |
| `wavetable-oscillator-processor` (`s("wt_...")`) | No | — (needs wavetable sample data + ~18 warp modes) | upstream only: [superdough/worklets.mjs:1151](../../node_modules/superdough/worklets.mjs#L1151) | Yes | When ported, write it as a C++ kernel from the start. |
| `phase-vocoder-processor` (`.stretch()`) | No | — (FFT overlap-add subsystem) | upstream only: [superdough/worklets.mjs:595](../../node_modules/superdough/worklets.mjs#L595) | Yes | Same: C++ kernel from the start. |
| `byte-beat-processor` (`s("bytebeat")`) | No | — (evaluates code per sample; needs an interpreter) | upstream only: [superdough/worklets.mjs:887](../../node_modules/superdough/worklets.mjs#L887) | Yes | A JS port would be very expensive per sample; would need a C++ expression interpreter. |
| `generic-processor` (kabelsalat) | No | — (dynamic code + a whole synthesis system) | upstream only: [superdough/worklets.mjs:1486](../../node_modules/superdough/worklets.mjs#L1486) | Opt-in | — |
| `dough-processor` (supradough, `dough()`) | No | — (needs browser `window`, dynamic `addModule`) | upstream only: supradough package | Opt-in | — |

### Context extensions and other superdough-built pieces

| Name | Covered? | How | Source | Strudel? | Savings left? |
|---|---|---|---|---|---|
| `BaseAudioContext.createFeedbackDelay()` (`.delay()`) | Yes | Shim, native C++ kernel (`feedbackDelay.ts` replaces superdough's graph-cycle version; kept alive by a silent `ConstantSourceNode`) | [feedbackDelay.ts:160](worklets/feedbackDelay.ts#L160), [feedbackDelay.ts:49](worklets/feedbackDelay.ts#L49), [SoundWalkKernels.cpp:199](../../node_modules/react-native-audio-api/common/cpp/audioapi/dsp/SoundWalkKernels.cpp#L199) | Yes | — |
| `BaseAudioContext.createReverb()` (`.room()`) | Partial | superdough's own code on RNAA `ConvolverNode`, wrapped by `reverbGuard.ts` (IR capped at 0.6s, makeup gain); or, by default, the C++ FDN reverb (`fdnReverb` switch) | [superdough/reverb.mjs](../../node_modules/superdough/reverb.mjs), [reverbGuard.ts:140](worklets/reverbGuard.ts#L140) | Yes | **Done**: see ConvolverNode (FDN kernel, IR cache). |
| `BaseAudioContext.createVowelFilter()` (`.vowel()`) | Yes | superdough's own code on native `BiquadFilterNode`s (explicit stereo fix) | [superdough/vowel.mjs:83](../../node_modules/superdough/vowel.mjs#L83) | Yes | — |
| Noise sources (`s("white/pink/brown/crackle")`) | Yes | superdough's own JS-generated `AudioBuffer`s on RNAA; crackle from our buffer pool (`crackleCache` switch) | [superdough/noise.mjs:7](../../node_modules/superdough/noise.mjs#L7), [crackleCache.ts:52](crackleCache.ts#L52) | Yes | **Done** (`crackleCache`, on): crackle no longer regenerates a 2 s buffer per note. |
| Node pooling (`nodePools.mjs`) | Yes | superdough's own code; works via the `instanceof` polyfills | [superdough/nodePools.mjs:67](../../node_modules/superdough/nodePools.mjs#L67), [rnGlobalPolyfills.ts:258](rnGlobalPolyfills.ts#L258) | Yes | — |

## Outside the Web Audio API, but on the audio thread

- **Scheduler clock** (`src/audio/audioClock.ts`, replaces `setInterval` for
  Strudel's Cyclist so patterns keep going under screen lock on Android).
  **Done** (`nativeClock`, on by default): ticks come from a looping silent
  `AudioBufferSourceNode`'s native `onPositionChanged` event
  ([audioClock.ts:84](audioClock.ts#L84)), so no JS runs on the audio thread
  in a normal pattern any more. The original JS `WorkletSourceNode` clock
  ([audioClock.ts:56](audioClock.ts#L56)) is the switch-off fallback.

## Coverage percentages

Counted per row of the tables above (rows that group several members,
like `positionX/Y/Z`, count once). Partial counts as half.

| Scope | Rows | Yes | Partial | No | Coverage (partial = ½) | Present at all (Yes + Partial) |
|---|---|---|---|---|---|---|
| **Whole standard Web Audio API** | 140 | 88 | 16 | 36 | **69%** | 74% |
| **Everything Strudel uses in normal patterns** (standard + superdough rows marked "Yes") | 93 | 74 | 16 | 3 | **88%** | 97% |
| Same, including opt-in features | 103 | 80 | 16 | 7 | 85% | 93% |
| Strudel's standard-API part only | 74 | 61 | 13 | 0 | 91% | 100% |
| superdough's own processors/extensions only | 19 | 13 | 3 | 3 | 76% | 84% |

What the gaps are:

- **Standard API gaps** are mostly things Strudel never touches: 3D
  spatialization (`PannerNode`/`AudioListener`/`createPanner`/`listener`, 13 of the 36 "No" rows),
  media streams, latency reporting, output device selection, and the
  deprecated `ScriptProcessorNode`. `PannerNode` could matter later for a
  location-based walk (sound sources placed in space).
- **Every standard API member Strudel's normal patterns use is present.**
  The 13 partial rows are working shims with a documented limit (stereo-only
  channel routing, k-rate worklet params, capped reverb IR, one-way `port`).
- **The 3 missing Strudel pieces** are the unported processors that normal
  patterns can reach: wavetable (`wt_` sounds), phase vocoder (`.stretch()`),
  and bytebeat.

To recount after editing the tables, count rows by the "Covered?" and
"Strudel?" columns; a Strudel row is one marked "Yes" (or "Opt-in" for the
opt-in line).
