// Real browser Web Audio API — mirrors App.tsx's demo list exactly (same
// ids/labels/params), so a listener can A/B compare the RN shim's output
// against the real thing. compressor/feedback-delay use the browser's own
// native DynamicsCompressorNode / a real DelayNode subclass (no worklet
// needed for either); everything else that's not a plain built-in node
// loads worklets/superdough-processors.js — superdough's actual processor
// classes, not a reimplementation. See CLAUDE.md and src/audio/README.md
// (in the parent project) for what this is validating.

import { createTestWavArrayBuffer } from './testWav';
import {
  setupStrudelTest,
  setupStrudelSampleTest,
  setupStrudelEffectSurfaceTest,
  setupStrudelEvaluateTest,
  setupStrudelEffectDemos,
} from './strudelTest';

interface Demo {
  id: string;
  label: string;
  description: string;
  durationMs: number;
  // Absent for disabled entries — nothing to play yet, see reason below.
  play?: (context: AudioContext) => void;
  // Disabled entries only: why this processor isn't ported, mirroring
  // App.tsx's 'planned' entries and src/audio/README.md's "Explicitly not
  // ported this pass" section — kept visible in the app itself, not just
  // the doc.
  reason?: string;
}

// Matches superdough's feedbackdelay.mjs exactly (see the parent project's
// src/audio/worklets/feedbackDelay.ts for the RNAA port of the same logic).
class FeedbackDelayNode extends DelayNode {
  feedbackGain: GainNode;
  feedback: AudioParam;
  delayGain: GainNode;

  constructor(ac: BaseAudioContext, wet: number, time: number, feedback: number) {
    super(ac);
    wet = Math.abs(wet);
    this.delayTime.value = time;

    this.feedbackGain = ac.createGain();
    this.feedbackGain.gain.value = Math.min(Math.abs(feedback), 0.995);
    this.feedback = this.feedbackGain.gain;

    this.delayGain = ac.createGain();
    this.delayGain.gain.value = wet;

    this.connect(this.feedbackGain);
    this.connect(this.delayGain);
    this.feedbackGain.connect(this);

    this.connect = ((target: AudioNode) => this.delayGain.connect(target)) as typeof this.connect;
  }
}

const demos: Demo[] = [
  {
    id: 'oscillator-gain',
    label: 'Oscillator + Gain',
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
    description:
      'Short blip with echo repeats — DelayNode. Real browsers allow this feedback→delay graph cycle; react-native-audio-api does not (see CLAUDE.md), so the mobile app’s same-named demo is single-tap only.',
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
      osc.stop(context.currentTime + 0.2);
    },
  },
  {
    id: 'stereo-panner',
    label: 'Stereo Panner',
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
    description:
      'A synthesized "sample" WAV, decoded and played via context.decodeAudioData() + AudioBufferSourceNode at 1.4x playbackRate — the real pathway superdough uses for drum/instrument samples.',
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
    description: 'Tone through crush-processor — real AudioWorkletNode',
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
    description: 'Sawtooth through ladder-processor — real AudioWorkletNode',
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
    description:
      "Filter cutoff swept via setValueAtTime/exponentialRampToValueAtTime — the exact automation shape superdough's real getParamADSR helper uses. Real browser AudioParam automation, already spec-compliant — the reference for the mobile shim's newly-added automation support.",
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
      cutoff.setValueAtTime(200, t0);
      cutoff.exponentialRampToValueAtTime(4000, t0 + 0.8);
      cutoff.exponentialRampToValueAtTime(200, t0 + 2);
      const gain = context.createGain();
      gain.gain.value = 0.2;
      osc.connect(ladder);
      ladder.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 2.2);
    },
  },
  {
    id: 'coarse',
    label: 'Coarse (sample & hold)',
    description: 'Tone through coarse-processor — real AudioWorkletNode',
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
    description: 'Tone through shape-processor — real AudioWorkletNode',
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
    description: 'Tone through distort-processor — real AudioWorkletNode',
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
    description: "Tone with gain modulated by lfo-processor's output",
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
      lfo.parameters.get('shape')!.value = 1;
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
    description: "Sustained tone shaped by envelope-processor's output",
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
    description: 'Clicky burst through transient-processor',
    durationMs: 1500,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 660;
      const clickGain = context.createGain();
      clickGain.gain.setValueAtTime(0, context.currentTime);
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
    description: "pulse-oscillator's own feedback-FM tone",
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
    description: 'Detuned unison sawtooth stack',
    durationMs: 3000,
    play: (context) => {
      // supersaw-oscillator writes L/R separately — needs 2 output channels,
      // matching superdough's own construction (synth.mjs).
      const supersaw = new AudioWorkletNode(context, 'supersaw-oscillator', {
        outputChannelCount: [2],
      });
      supersaw.parameters.get('frequency')!.value = 110;
      supersaw.parameters.get('voices')!.value = 6;
      supersaw.parameters.get('freqspread')!.value = 0.3;
      // begin/end default to -1 ("undefined") — without an explicit begin,
      // the processor's `!beginDefined` guard keeps it silent forever.
      supersaw.parameters.get('begin')!.value = context.currentTime;
      supersaw.parameters.get('end')!.value = context.currentTime + 3;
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
    description: "Loud burst through the browser's native DynamicsCompressorNode",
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
    description:
      "Sustained sawtooth through djf-processor — a single-knob DJ mixer-style filter (center = bypass, one direction sweeps toward low-pass/muffled, the other toward high-pass/thin), automated bright -> bypass -> muffled via real AudioParam automation. The reference for the mobile shim's newly-ported djf-processor.",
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
    description:
      "Short blip with echoes via a real DelayNode subclass (the graph-cycle trick, matching superdough's own feedbackdelay.mjs) — works fine here since real browsers allow the cycle. The mobile app's same-named demo instead uses its own delay-line worklet, since react-native-audio-api doesn't. Params matched to \"Delay + Feedback\" above (same osc frequency/type, same delay/feedback amounts) for a direct A/B — both route through the same real native DelayNode here, so they should sound identical.",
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
      envelope.connect(context.destination);
      envelope.connect(feedbackDelay);
      feedbackDelay.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 0.2);
    },
  },
  {
    id: 'wavetable-oscillator',
    label: 'Wavetable Oscillator',
    description: 'Not built yet',
    durationMs: 0,
    reason:
      "Needs external wavetable sample data (options.frames, sent via .port.postMessage) that this project doesn't source yet, plus ~18 phase-warp modes (worklets.mjs's WarpMode enum) — a data dependency, not just a math port.",
  },
  {
    id: 'byte-beat-processor',
    label: 'Byte Beat',
    description: 'Not built yet',
    durationMs: 0,
    reason:
      'The original evaluates user-supplied "bytebeat" expression code via new Function(...) per sample. Hermes (the mobile shim’s target) doesn’t reliably support dynamic code evaluation — would need a real expression parser/interpreter instead of a port.',
  },
  {
    id: 'generic-processor',
    label: 'Generic Processor',
    description: 'Not built yet',
    durationMs: 0,
    reason:
      "Same new Function(...) problem as Byte Beat, plus it instantiates a whole separate synthesis system (@kabelsalat/lib's UGEN graph) dynamically — out of scope by a wide margin.",
  },
  {
    id: 'phase-vocoder-processor',
    label: 'Phase Vocoder',
    description: 'Not built yet',
    durationMs: 0,
    reason:
      'Extends OLAProcessor (an overlap-add framework) and uses fft.js for FFT-based time-stretch/pitch-shift — a substantial, self-contained DSP subsystem not attempted this pass.',
  },
];

let sharedContext: AudioContext | null = null;
let workletModuleLoaded = false;

async function getContext(): Promise<AudioContext> {
  if (!sharedContext) {
    sharedContext = new AudioContext();
  }
  if (!workletModuleLoaded) {
    await sharedContext.audioWorklet.addModule('/worklets/superdough-processors.js');
    workletModuleLoaded = true;
  }
  if (sharedContext.state === 'suspended') {
    await sharedContext.resume();
  }
  return sharedContext;
}

function render(): void {
  const container = document.getElementById('demos')!;
  container.innerHTML = '';

  for (const demo of demos) {
    const planned = !demo.play;
    const button = document.createElement('button');
    button.className = planned ? 'card planned' : 'card';
    button.disabled = planned;
    button.innerHTML = `
      <div class="card-header">
        <span class="card-label">${demo.label}</span>
        <span class="badge${planned ? ' badge-planned' : ''}">${planned ? 'not built' : 'web audio'}</span>
      </div>
      <div class="card-description">${planned ? demo.reason : demo.description}</div>
    `;
    if (!planned) {
      button.addEventListener('click', () => {
        void (async () => {
          const context = await getContext();
          demo.play!(context);
          button.classList.add('playing');
          setTimeout(() => button.classList.remove('playing'), demo.durationMs);
        })();
      });
    }
    container.appendChild(button);
  }
}

render();
setupStrudelTest();
setupStrudelSampleTest();
setupStrudelEffectSurfaceTest();
setupStrudelEvaluateTest();
setupStrudelEffectDemos();
