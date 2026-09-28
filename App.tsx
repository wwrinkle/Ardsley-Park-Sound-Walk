// DEMO / TEST HARNESS — not the real app UI (that's still explicitly
// deferred per CLAUDE.md until the web-audio compatibility layer is done).
// One button per Web Audio API exercised so far, each playing a short
// example through react-native-audio-api directly (no Strudel pattern
// parser wired up yet — that's a separate, much larger integration).
// "native" = react-native-audio-api's own node; "built here" = ours —
// webAudioShim.ts's AudioWorkletNode (over WorkletProcessingNode/
// WorkletSourceNode), compressorNode.ts's DynamicsCompressorNode, or
// feedbackDelay.ts's FeedbackDelayNode. See src/audio/README.md for the
// checklist of what's confirmed working on-device vs. what still needs
// testing — that's the actual source of truth, not this file.

import 'rn-strudel/environment';
import { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { AudioContext } from 'react-native-audio-api';
import { runAudioRuntimeBenchmark, runEffectBenchmark, runNativeKernelBenchmark } from './src/audio/benchmark';
import {
  AudioWorkletNode,
  DynamicsCompressorNode,
  FeedbackDelayNode,
  startBackgroundPlayback,
  stopBackgroundPlayback,
} from 'rn-web-audio-compat';
import { registerStrudelProcessors } from 'rn-strudel';
import { createTestWavArrayBuffer } from './src/audio/testWav';
import { MapSpike } from './src/spike/MapSpike';
import { OPTIMIZATIONS, isOptimizationEnabled, setOptimizationEnabled } from './src/audio/optimizations';
import {
  measureAudioLoad,
  toggleStrudelProofOfLife,
  toggleStrudelSamplePattern,
  toggleStrudelEffectSurfaceTest,
  toggleStrudelEvaluateTest,
  toggleEffectDemo,
  effectDemos,
} from './src/audio/strudelSetup';

// The native demos below construct superdough's processors by name, so register them up front.
registerStrudelProcessors();

type Source = 'native' | 'shim' | 'planned';

interface Demo {
  id: string;
  label: string;
  source: Source;
  description: string;
  durationMs: number;
  // Absent for 'planned' entries — nothing to play yet, see reason below.
  play?: (context: AudioContext) => void;
  // 'planned' entries only: why this processor isn't ported, so the gap is
  // visible in the app itself, not just src/audio/README.md.
  reason?: string;
}

const demos: Demo[] = [
  {
    id: 'oscillator-gain',
    label: 'Oscillator + Gain',
    source: 'native',
    description: 'Plain 440Hz tone — OscillatorNode, GainNode',
    durationMs: 1200,
    play: (context) => {
      const osc = context.createOscillator();
      osc.frequency.value = 440;

      const gain = context.createGain();
      gain.gain.value = 0.2;

      osc.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1);
    },
  },
  {
    id: 'biquad-filter',
    label: 'Biquad Lowpass',
    source: 'native',
    description: 'Sawtooth through a swept lowpass — BiquadFilterNode',
    durationMs: 1800,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 220;

      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 8;
      filter.frequency.setValueAtTime(200, context.currentTime);
      filter.frequency.exponentialRampToValueAtTime(4000, context.currentTime + 1.5);

      const gain = context.createGain();
      gain.gain.value = 0.2;

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.5);
    },
  },
  {
    id: 'delay-echo',
    label: 'Delay + Feedback',
    source: 'native',
    description:
      'Single delayed tap only, no repeats — react-native-audio-api rejects the feedback→delay graph cycle this needs (see CLAUDE.md). Compare against "Feedback Delay" below, which sidesteps it with its own delay line.',
    durationMs: 2200,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 440;

      const envelope = context.createGain();
      envelope.gain.setValueAtTime(0.3, context.currentTime);
      envelope.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.15);

      const delay = context.createDelay(1);
      delay.delayTime.value = 0.22;

      const feedback = context.createGain();
      feedback.gain.value = 0.45;

      osc.connect(envelope);
      envelope.connect(context.destination);
      envelope.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(context.destination);

      osc.start();
      // NOT stopped early on purpose — react-native-audio-api stops
      // scheduling a node's downstream chain shortly after its upstream
      // source stops, even if downstream nodes still have content queued
      // (no tail-time/keep-alive mechanism). The oscillator is already
      // inaudible after the envelope's 0.15s decay; this just keeps the
      // engine actively processing for the delay's tail. See CLAUDE.md.
      osc.stop(context.currentTime + 2);
    },
  },
  {
    id: 'stereo-panner',
    label: 'Stereo Panner',
    source: 'native',
    description: 'Tone panned hard left → right — StereoPannerNode',
    durationMs: 2200,
    play: (context) => {
      const osc = context.createOscillator();
      osc.frequency.value = 330;

      const panner = context.createStereoPanner();
      panner.pan.setValueAtTime(-1, context.currentTime);
      panner.pan.linearRampToValueAtTime(1, context.currentTime + 2);

      const gain = context.createGain();
      gain.gain.value = 0.2;

      osc.connect(panner);
      panner.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 2);
    },
  },
  {
    id: 'sample-playback',
    label: 'Sample Playback',
    source: 'native',
    description:
      'A synthesized "sample" WAV, decoded and played via context.decodeAudioData() + AudioBufferSourceNode at 1.4x playbackRate — the real pathway superdough uses for drum/instrument samples (fetch → ArrayBuffer → decodeAudioData), not tested anywhere in this project until now.',
    durationMs: 1200,
    play: (context) => {
      void (async () => {
        const wavBytes = createTestWavArrayBuffer(context.sampleRate);
        const buffer = await context.decodeAudioData(wavBytes);

        const source = context.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = 1.4;

        const gain = context.createGain();
        gain.gain.value = 0.5;

        source.connect(gain);
        gain.connect(context.destination);
        source.start();
      })();
    },
  },
  {
    id: 'crush',
    label: 'Bitcrush',
    source: 'shim',
    description: "Tone through crush-processor — webAudioShim's AudioWorkletNode",
    durationMs: 1800,
    play: (context) => {
      const osc = context.createOscillator();
      osc.frequency.value = 220;

      const crush = new AudioWorkletNode(context, 'crush-processor');
      crush.parameters.get('crush')!.value = 4;

      const gain = context.createGain();
      gain.gain.value = 0.15;

      osc.connect(crush);
      crush.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.5);
    },
  },
  {
    id: 'ladder',
    label: 'Ladder Filter',
    source: 'shim',
    description: "Sawtooth through ladder-processor — webAudioShim's AudioWorkletNode",
    durationMs: 1800,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 110;

      const ladder = new AudioWorkletNode(context, 'ladder-processor');
      ladder.parameters.get('frequency')!.value = 400;
      ladder.parameters.get('q')!.value = 4;
      ladder.parameters.get('drive')!.value = 1;

      const gain = context.createGain();
      gain.gain.value = 0.2;

      osc.connect(ladder);
      ladder.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.5);
    },
  },
  {
    id: 'ladder-envelope',
    label: 'Ladder Filter Envelope',
    source: 'shim',
    description:
      "Filter cutoff swept via setValueAtTime/exponentialRampToValueAtTime on a LiveAudioParam — the exact automation shape superdough's real getParamADSR helper uses on this same param. Newly added: LiveAudioParam only had a plain .value before this.",
    durationMs: 2200,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 110;

      const ladder = new AudioWorkletNode(context, 'ladder-processor');
      ladder.parameters.get('q')!.value = 5;
      ladder.parameters.get('drive')!.value = 1;

      const cutoff = ladder.parameters.get('frequency')!;
      const t0 = context.currentTime;
      // Mirrors superdough's helpers.mjs getParamADSR exactly: setValueAtTime
      // at the envelope's start, then ramp(s) toward each subsequent stage.
      cutoff.setValueAtTime(200, t0);
      cutoff.exponentialRampToValueAtTime(4000, t0 + 0.8);
      cutoff.exponentialRampToValueAtTime(200, t0 + 2);

      const gain = context.createGain();
      gain.gain.value = 0.2;

      osc.connect(ladder);
      ladder.connect(gain);
      gain.connect(context.destination);
      osc.start();
      // Kept alive for the whole sweep — see CLAUDE.md's "No tail-time"
      // section; the engine would otherwise stop calling this node's
      // process() once the oscillator stops, cutting the sweep short.
      osc.stop(context.currentTime + 2.2);
    },
  },
  {
    id: 'coarse',
    label: 'Coarse (sample & hold)',
    source: 'shim',
    description: "Tone through coarse-processor — webAudioShim's AudioWorkletNode",
    durationMs: 1800,
    play: (context) => {
      const osc = context.createOscillator();
      osc.frequency.value = 220;

      const coarse = new AudioWorkletNode(context, 'coarse-processor');
      coarse.parameters.get('coarse')!.value = 20;

      const gain = context.createGain();
      gain.gain.value = 0.15;

      osc.connect(coarse);
      coarse.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.5);
    },
  },
  {
    id: 'shape',
    label: 'Shape (waveshaper)',
    source: 'shim',
    description: "Tone through shape-processor — webAudioShim's AudioWorkletNode",
    durationMs: 1800,
    play: (context) => {
      const osc = context.createOscillator();
      osc.frequency.value = 220;

      const shape = new AudioWorkletNode(context, 'shape-processor');
      shape.parameters.get('shape')!.value = 0.85;
      shape.parameters.get('postgain')!.value = 0.6;

      const gain = context.createGain();
      gain.gain.value = 0.2;

      osc.connect(shape);
      shape.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.5);
    },
  },
  {
    id: 'distort',
    label: 'Distort (chebyshev)',
    source: 'shim',
    description: "Tone through distort-processor — webAudioShim's AudioWorkletNode",
    durationMs: 1800,
    play: (context) => {
      const osc = context.createOscillator();
      osc.frequency.value = 165;

      const distort = new AudioWorkletNode(context, 'distort-processor', {
        processorOptions: { algorithm: 'chebyshev' },
      });
      distort.parameters.get('distort')!.value = 3;
      distort.parameters.get('postgain')!.value = 0.5;

      const gain = context.createGain();
      gain.gain.value = 0.2;

      osc.connect(distort);
      distort.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.5);
    },
  },
  {
    id: 'lfo',
    label: 'LFO (tremolo)',
    source: 'shim',
    description: "Tone with gain modulated by lfo-processor's output — a source-style node",
    durationMs: 2200,
    play: (context) => {
      const osc = context.createOscillator();
      osc.frequency.value = 330;

      const gain = context.createGain();
      gain.gain.value = 0.1;

      const lfo = new AudioWorkletNode(context, 'lfo-processor');
      lfo.parameters.get('frequency')!.value = 5;
      lfo.parameters.get('depth')!.value = 0.15;
      lfo.parameters.get('end')!.value = 10;
      lfo.parameters.get('shape')!.value = 1; // sine

      osc.connect(gain);
      gain.connect(context.destination);
      lfo.connect(gain.gain);

      osc.start();
      osc.stop(context.currentTime + 2);
    },
  },
  {
    id: 'envelope',
    label: 'Envelope (pluck)',
    source: 'shim',
    description: "Sustained tone shaped by envelope-processor's output — a source-style node",
    durationMs: 2200,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 220;

      const gain = context.createGain();
      gain.gain.value = 0;

      const envelope = new AudioWorkletNode(context, 'envelope-processor');
      const envelopeT0 = context.currentTime;
      envelope.parameters.get('begin')!.value = envelopeT0 + 0.05;
      envelope.parameters.get('end')!.value = envelopeT0 + 1.5;
      envelope.parameters.get('attack')!.value = 0.01;
      envelope.parameters.get('decay')!.value = 0.15;
      envelope.parameters.get('sustain')!.value = 0.25;
      envelope.parameters.get('release')!.value = 0.3;
      envelope.parameters.get('depth')!.value = 0.35;

      osc.connect(gain);
      gain.connect(context.destination);
      envelope.connect(gain.gain);

      osc.start();
      osc.stop(context.currentTime + 2);
    },
  },
  {
    id: 'transient',
    label: 'Transient shaper',
    source: 'shim',
    description: "Clicky burst through transient-processor — construction-time config, no live params",
    durationMs: 1500,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 660;

      const clickGain = context.createGain();
      clickGain.gain.setValueAtTime(0, context.currentTime);
      // A handful of sharp clicks to give the attack/sustain follower
      // something to react to.
      for (let i = 0; i < 5; i++) {
        const t = context.currentTime + i * 0.2;
        clickGain.gain.setValueAtTime(0.8, t);
        clickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      }

      const transient = new AudioWorkletNode(context, 'transient-processor', {
        processorOptions: {
          attack: 0.8,
          sustain: -0.6,
          sensitivity: 0.6,
          mix: 1,
          begin: context.currentTime,
          end: context.currentTime + 1.2,
        },
      });

      const gain = context.createGain();
      gain.gain.value = 0.25;

      osc.connect(clickGain);
      clickGain.connect(transient);
      transient.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.2);
    },
  },
  {
    id: 'pulse-oscillator',
    label: 'Pulse Oscillator',
    source: 'shim',
    description: "pulse-oscillator's own feedback-FM tone — a source-style node, no upstream input",
    durationMs: 1800,
    play: (context) => {
      const pulse = new AudioWorkletNode(context, 'pulse-oscillator');
      pulse.parameters.get('frequency')!.value = 165;
      pulse.parameters.get('pulsewidth')!.value = 0.3;
      pulse.parameters.get('end')!.value = context.currentTime + 10;

      const gain = context.createGain();
      gain.gain.value = 0.6;

      pulse.connect(gain);
      gain.connect(context.destination);
    },
  },
  {
    id: 'supersaw',
    label: 'Supersaw Oscillator',
    source: 'shim',
    description: 'Detuned unison sawtooth stack — a source-style node with .port.postMessage reset',
    durationMs: 3000,
    play: (context) => {
      const supersaw = new AudioWorkletNode(context, 'supersaw-oscillator');
      supersaw.parameters.get('frequency')!.value = 110;
      supersaw.parameters.get('voices')!.value = 6;
      supersaw.parameters.get('freqspread')!.value = 0.3;
      // begin/end default to -1 ("undefined") — without an explicit begin,
      // the processor's `!beginDefined` guard keeps it silent forever.
      supersaw.parameters.get('begin')!.value = context.currentTime;
      supersaw.parameters.get('end')!.value = context.currentTime + 3;
      // Exercises the .port mailbox — superdough sends this before reusing
      // a pooled node for a new note.
      supersaw.port.postMessage({ type: 'initialize' });

      const gain = context.createGain();
      gain.gain.value = 0.15;

      supersaw.connect(gain);
      gain.connect(context.destination);
    },
  },
  {
    id: 'compressor',
    label: 'Dynamics Compressor',
    source: 'shim',
    description: 'Loud burst through DynamicsCompressorNode — a standard node react-native-audio-api lacks',
    durationMs: 1500,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 220;

      const compressor = new DynamicsCompressorNode(context, {
        threshold: -24,
        knee: 6,
        ratio: 12,
        attack: 0.003,
        release: 0.1,
      });

      const gain = context.createGain();
      gain.gain.value = 0.5;

      osc.connect(compressor);
      compressor.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.2);
    },
  },
  {
    id: 'djf',
    label: 'DJ Filter',
    source: 'shim',
    description:
      "Sustained sawtooth through djf-processor — a single-knob DJ mixer-style filter (center = bypass, one direction sweeps toward low-pass/muffled, the other toward high-pass/thin), automated via LiveAudioParam from bright -> bypass -> muffled. Found while auditing superdough's full effect surface: superdough registers 15 worklet processors total, this one (used by .djf()) had been missed from tracking entirely until now.",
    durationMs: 3000,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 220;

      const djf = new AudioWorkletNode(context, 'djf-processor');
      const value = djf.parameters.get('value')!;
      const t0 = context.currentTime;
      value.setValueAtTime(0.9, t0);
      value.linearRampToValueAtTime(0.5, t0 + 1.0);
      value.linearRampToValueAtTime(0.05, t0 + 2.5);

      const gain = context.createGain();
      gain.gain.value = 0.25;

      osc.connect(djf);
      djf.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 2.8);
    },
  },
  {
    id: 'feedback-delay',
    label: 'Feedback Delay',
    source: 'shim',
    description:
      'Short blip with real repeating echoes — its own real-time delay line (circular buffer), not a native graph cycle, since react-native-audio-api rejects those (see the "Delay + Feedback" demo above). Confirmed working on-device: full decaying repeat train, matching the real Web Audio reference in web-demo. Same params as "Delay + Feedback" for a direct A/B.',
    durationMs: 2200,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 440;

      const envelope = context.createGain();
      envelope.gain.setValueAtTime(0.3, context.currentTime);
      envelope.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.15);

      const feedbackDelay = new FeedbackDelayNode(context, 1.0, 0.22, 0.45);

      osc.connect(envelope);
      envelope.connect(context.destination); // dry
      envelope.connect(feedbackDelay); // wet
      feedbackDelay.connect(context.destination);

      osc.start();
      // NOT stopped early on purpose — see the 'delay-echo' demo above and
      // CLAUDE.md's "No tail-time" section: react-native-audio-api stops
      // invoking a node's callback shortly after its upstream source
      // stops, with no tail-time/keep-alive mechanism, so the oscillator
      // has to stay scheduled for the whole tail even though it's already
      // inaudible after the envelope's 0.15s decay.
      osc.stop(context.currentTime + 2);
    },
  },
  {
    id: 'wavetable-oscillator',
    label: 'Wavetable Oscillator',
    source: 'planned',
    description: 'Not built yet',
    durationMs: 0,
    reason:
      'Needs external wavetable sample data (options.frames, sent via .port.postMessage) that this project doesn’t source yet, plus ~18 phase-warp modes (worklets.mjs’s WarpMode enum) — a data dependency, not just a math port.',
  },
  {
    id: 'byte-beat-processor',
    label: 'Byte Beat',
    source: 'planned',
    description: 'Not built yet',
    durationMs: 0,
    reason:
      'The original evaluates user-supplied "bytebeat" expression code via new Function(...) per sample. Hermes doesn’t reliably support dynamic code evaluation — would need a real expression parser/interpreter instead of a port.',
  },
  {
    id: 'generic-processor',
    label: 'Generic Processor',
    source: 'planned',
    description: 'Not built yet',
    durationMs: 0,
    reason:
      'Same new Function(...) problem as Byte Beat, plus it instantiates a whole separate synthesis system (@kabelsalat/lib’s UGEN graph) dynamically — out of scope by a wide margin.',
  },
  {
    id: 'phase-vocoder-processor',
    label: 'Phase Vocoder',
    source: 'planned',
    description: 'Not built yet',
    durationMs: 0,
    reason:
      'Extends OLAProcessor (an overlap-add framework) and uses fft.js for FFT-based time-stretch/pitch-shift — a substantial, self-contained DSP subsystem not attempted this pass.',
  },
];

export default function App() {
  const [showMapSpike, setShowMapSpike] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const [strudelPlaying, setStrudelPlaying] = useState(false);
  const [strudelBusy, setStrudelBusy] = useState(false);
  const [strudelSamplePlaying, setStrudelSamplePlaying] = useState(false);
  const [strudelSampleBusy, setStrudelSampleBusy] = useState(false);
  const [strudelEffectsPlaying, setStrudelEffectsPlaying] = useState(false);
  const [strudelEffectsBusy, setStrudelEffectsBusy] = useState(false);
  const [strudelEvaluatePlaying, setStrudelEvaluatePlaying] = useState(false);
  const [strudelEvaluateBusy, setStrudelEvaluateBusy] = useState(false);
  // One shared pair for every individual-effect demo, keyed by id, rather
  // than 15 separate useState pairs — they're mutually exclusive anyway
  // (one shared scheduler, see strudelSetup.ts), so only one can ever be
  // playing/busy at a time.
  const [activeEffectDemoId, setActiveEffectDemoId] = useState<string | null>(null);
  const [busyEffectDemoId, setBusyEffectDemoId] = useState<string | null>(null);
  const [benchLines, setBenchLines] = useState<string[]>([]);
  const [benchRunning, setBenchRunning] = useState(false);
  const onBenchmarkPress = () => {
    setBenchLines([]);
    setBenchRunning(true);
    runEffectBenchmark((line) => setBenchLines((prev) => [...prev, line]))
      .then(() => runAudioRuntimeBenchmark((line) => setBenchLines((prev) => [...prev, line])))
      .then(() => runNativeKernelBenchmark((line) => setBenchLines((prev) => [...prev, line])))
      .catch((err) => console.log('[BENCH] failed', err))
      .finally(() => setBenchRunning(false));
  };

  // CPU-saving switches (src/audio/optimizations.ts) and the audio-load meter, for A/B testing each saving on-device.
  const [, setOptimizationRevision] = useState(0);
  const onOptimizationPress = (id: (typeof OPTIMIZATIONS)[number]['id']) => {
    setOptimizationEnabled(id, !isOptimizationEnabled(id));
    setOptimizationRevision((r) => r + 1);
  };
  const [loadLines, setLoadLines] = useState<string[]>([]);
  const [loadRunning, setLoadRunning] = useState(false);
  const onMeasureLoadPress = () => {
    if (loadRunning) return;
    setLoadLines([]);
    setLoadRunning(true);
    measureAudioLoad(10, (line) => setLoadLines((prev) => [...prev, line]))
      .catch((err) => console.log('[LOAD] failed', err))
      .finally(() => setLoadRunning(false));
  };

  const onStrudelPress = () => {
    if (strudelBusy) return;
    setStrudelBusy(true);
    toggleStrudelProofOfLife()
      .then((isPlaying) => setStrudelPlaying(isPlaying))
      .catch((err) => {
        console.log('[STRUDEL] error', err);
      })
      .finally(() => setStrudelBusy(false));
  };

  const onStrudelSamplePress = () => {
    if (strudelSampleBusy) return;
    setStrudelSampleBusy(true);
    toggleStrudelSamplePattern()
      .then((isPlaying) => setStrudelSamplePlaying(isPlaying))
      .catch((err) => {
        console.log('[STRUDEL-SAMPLE] error', err);
      })
      .finally(() => setStrudelSampleBusy(false));
  };

  const onStrudelEffectsPress = () => {
    if (strudelEffectsBusy) return;
    setStrudelEffectsBusy(true);
    toggleStrudelEffectSurfaceTest()
      .then((isPlaying) => setStrudelEffectsPlaying(isPlaying))
      .catch((err) => {
        console.log('[STRUDEL-EFFECTS] error', err);
      })
      .finally(() => setStrudelEffectsBusy(false));
  };

  const onStrudelEvaluatePress = () => {
    if (strudelEvaluateBusy) return;
    setStrudelEvaluateBusy(true);
    toggleStrudelEvaluateTest()
      .then((isPlaying) => setStrudelEvaluatePlaying(isPlaying))
      .catch((err) => {
        console.log('[STRUDEL-EVALUATE] error', err);
      })
      .finally(() => setStrudelEvaluateBusy(false));
  };

  const onEffectDemoPress = (id: string) => {
    if (busyEffectDemoId != null) return;
    setBusyEffectDemoId(id);
    toggleEffectDemo(id)
      .then((isPlaying) => setActiveEffectDemoId(isPlaying ? id : null))
      .catch((err) => {
        console.log('[STRUDEL-EFFECT-DEMO]', id, 'error', err);
      })
      .finally(() => setBusyEffectDemoId(null));
  };

  const run = (demo: Demo) => {
    if (!demo.play) return;

    contextRef.current?.close();

    const context = new AudioContext();
    contextRef.current = context;

    void startBackgroundPlayback();
    demo.play(context);

    setPlayingId(demo.id);
    setTimeout(() => {
      context.close();
      void stopBackgroundPlayback();
      setPlayingId((current) => (current === demo.id ? null : current));
    }, demo.durationMs);
  };

  if (showMapSpike) {
    return (
      <View style={styles.container}>
        <StatusBar style="auto" />
        <MapSpike onClose={() => setShowMapSpike(false)} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="auto" />
      <FlatList
        contentContainerStyle={styles.list}
        data={demos}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View>
            <Text style={styles.title}>Web Audio API demo</Text>
            <Pressable style={styles.card} onPress={() => setShowMapSpike(true)}>
              <Text style={styles.cardLabel}>Map spike (MapLibre + PMTiles)</Text>
            </Pressable>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            style={[
              styles.card,
              playingId === item.id && styles.cardPlaying,
              item.source === 'planned' && styles.cardPlanned,
            ]}
            disabled={item.source === 'planned'}
            onPress={() => run(item)}
          >
            <View style={styles.cardHeader}>
              <Text style={[styles.cardLabel, item.source === 'planned' && styles.cardLabelPlanned]}>
                {item.label}
              </Text>
              <Text
                style={[
                  styles.badge,
                  item.source === 'native'
                    ? styles.badgeNative
                    : item.source === 'shim'
                      ? styles.badgeShim
                      : styles.badgePlanned,
                ]}
              >
                {item.source === 'native' ? 'native' : item.source === 'shim' ? 'built here' : 'not built'}
              </Text>
            </View>
            <Text style={styles.cardDescription}>{item.source === 'planned' ? item.reason : item.description}</Text>
          </Pressable>
        )}
        ListFooterComponent={
          <View style={styles.footer}>
            <Text style={styles.sectionTitle}>CPU savings (A/B)</Text>
            {OPTIMIZATIONS.map((opt) => {
              const on = isOptimizationEnabled(opt.id);
              return (
                <Pressable key={opt.id} style={styles.card} onPress={() => onOptimizationPress(opt.id)}>
                  <View style={styles.cardHeader}>
                    <Text style={styles.cardLabel}>{opt.label}</Text>
                    <Text style={[styles.badge, on ? styles.badgeShim : styles.badgePlanned]}>{on ? 'on' : 'off'}</Text>
                  </View>
                  <Text style={styles.cardDescription}>{opt.description}</Text>
                </Pressable>
              );
            })}
            <Pressable style={styles.card} disabled={loadRunning} onPress={onMeasureLoadPress}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardLabel}>Measure audio load (10 s)</Text>
                <Text style={[styles.badge, styles.badgeShim]}>{loadRunning ? 'running' : 'bench'}</Text>
              </View>
              <Text style={styles.cardDescription}>
                Start a Strudel demo first, then press. Reports the whole audio thread's load (native timing around
                every render callback) and per-kernel cost. Also logged as [LOAD].
              </Text>
              {loadLines.map((line, i) => (
                <Text key={i} style={styles.cardDescription}>
                  {line}
                </Text>
              ))}
            </Pressable>
            <Pressable
              style={[styles.card, strudelPlaying && styles.cardPlaying]}
              disabled={strudelBusy}
              onPress={onStrudelPress}
            >
              <View style={styles.cardHeader}>
                <Text style={styles.cardLabel}>Real Strudel Pattern (proof of life)</Text>
                <Text style={[styles.badge, styles.badgeShim]}>strudel</Text>
              </View>
              <Text style={styles.cardDescription}>
                {strudelBusy
                  ? 'starting…'
                  : 'note("c3 eb3 g3 c4").s("sawtooth").cutoff(800) — real @strudel/core + @strudel/webaudio + superdough, unmodified, running against webAudioShim.ts. .room() removed after a confirmed native SIGSEGV crash in react-native-audio-api\'s ConvolverNode — see the effect demos below for reverb\'s status. Tap again to stop.'}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.card, strudelSamplePlaying && styles.cardPlaying]}
              disabled={strudelSampleBusy}
              onPress={onStrudelSamplePress}
            >
              <View style={styles.cardHeader}>
                <Text style={styles.cardLabel}>Real Strudel Sample Pattern</Text>
                <Text style={[styles.badge, styles.badgeShim]}>strudel</Text>
              </View>
              <Text style={styles.cardDescription}>
                {strudelSampleBusy
                  ? 'loading dirt-samples…'
                  : 's("bd sd") — real @strudel/core + superdough sample loading (the same 6-manifest default sample set strudel.cc itself loads). Tap again to stop.'}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.card, strudelEffectsPlaying && styles.cardPlaying]}
              disabled={strudelEffectsBusy}
              onPress={onStrudelEffectsPress}
            >
              <View style={styles.cardHeader}>
                <Text style={styles.cardLabel}>Real Strudel Effect Surface Test</Text>
                <Text style={[styles.badge, styles.badgeShim]}>strudel</Text>
              </View>
              <Text style={styles.cardDescription}>
                {strudelEffectsBusy
                  ? 'starting…'
                  : '.cutoff(2000).pan(0.2).phaser(4).phaserdepth(0.8).vowel("a").tremolo(6).compressor(...) — exercises native-primitive effects (filter, pan, phaser, vowel, tremolo, compressor) through a real pattern for the first time, not just isolated demo buttons. Tap again to stop.'}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.card, strudelEvaluatePlaying && styles.cardPlaying]}
              disabled={strudelEvaluateBusy}
              onPress={onStrudelEvaluatePress}
            >
              <View style={styles.cardHeader}>
                <Text style={styles.cardLabel}>Real Strudel evaluate() Test</Text>
                <Text style={[styles.badge, styles.badgeShim]}>strudel</Text>
              </View>
              <Text style={styles.cardDescription}>
                {strudelEvaluateBusy
                  ? 'starting…'
                  : 'evaluate(\'note("c3 eb3 g3 c4").s("sawtooth").cutoff(800)\') — turns a raw pattern-code STRING into a running pattern via @strudel/core\'s real Function()-constructor-based eval, not a direct JS API call like every other demo here. Verifies Hermes actually supports this. Tap again to stop.'}
              </Text>
            </Pressable>
            <Pressable style={styles.card} disabled={benchRunning} onPress={onBenchmarkPress}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardLabel}>Effect Benchmark</Text>
                <Text style={[styles.badge, styles.badgeShim]}>bench</Text>
              </View>
              <Text style={styles.cardDescription}>
                {benchRunning
                  ? 'running… (about 30 seconds, keep the app idle)'
                  : 'Times every worklet processor in Hermes (us per 128-sample block vs the 2.67ms budget) plus noise/reverb-IR generation. Results also go to the log as [BENCH] lines.'}
              </Text>
              {benchLines.map((line, i) => (
                <Text key={i} style={styles.cardDescription}>
                  {line}
                </Text>
              ))}
            </Pressable>
            {effectDemos.map((demo) => {
              const isPlaying = activeEffectDemoId === demo.id;
              const isBusy = busyEffectDemoId === demo.id;
              return (
                <Pressable
                  key={demo.id}
                  style={[styles.card, isPlaying && styles.cardPlaying]}
                  disabled={busyEffectDemoId != null}
                  onPress={() => onEffectDemoPress(demo.id)}
                >
                  <View style={styles.cardHeader}>
                    <Text style={styles.cardLabel}>{demo.label}</Text>
                    <Text style={[styles.badge, styles.badgeShim]}>strudel</Text>
                  </View>
                  <Text style={styles.cardDescription}>{isBusy ? 'starting…' : demo.description}</Text>
                </Pressable>
              );
            })}
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    paddingTop: 60,
  },
  list: {
    paddingHorizontal: 16,
    paddingBottom: 32,
    gap: 10,
  },
  footer: {
    gap: 10,
    marginTop: 10,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginTop: 16,
    marginBottom: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 16,
  },
  card: {
    backgroundColor: '#f2f2f2',
    borderRadius: 10,
    padding: 14,
  },
  cardPlaying: {
    backgroundColor: '#dbeafe',
  },
  cardPlanned: {
    backgroundColor: '#f8f8f8',
    opacity: 0.6,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardLabel: {
    fontSize: 17,
    fontWeight: '600',
  },
  cardLabelPlanned: {
    color: '#888',
  },
  cardDescription: {
    marginTop: 4,
    color: '#555',
    fontSize: 13,
  },
  badge: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
    textTransform: 'uppercase',
  },
  badgeNative: {
    backgroundColor: '#e0e7ff',
    color: '#3730a3',
  },
  badgeShim: {
    backgroundColor: '#dcfce7',
    color: '#166534',
  },
  badgePlanned: {
    backgroundColor: '#e5e5e5',
    color: '#6b6b6b',
  },
});
