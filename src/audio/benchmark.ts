// On-device cost benchmark for every worklet processor, plus the JS-side
// one-time generation costs (noise buffers, reverb impulse response).
//
// Runs each processor's real `process()` in Hermes on the JS thread with
// realistic input, and reports ms per 128-sample stereo block against the
// 2.67ms real-time budget at 48kHz. This is the same engine (Hermes) and the
// same code the audio-thread worklets run, minus audio-thread scheduling
// effects, so treat the numbers as a close approximation of the real cost of
// ONE live voice of that effect. Run it with the app otherwise idle.

import { compressorProcessor } from './worklets/processors/compressorProcessor';
import { coarseProcessor } from './worklets/processors/coarseProcessor';
import { crushProcessor } from './worklets/processors/crushProcessor';
import { distortProcessor } from './worklets/processors/distortProcessor';
import { djfProcessor } from './worklets/processors/djfProcessor';
import { envelopeProcessor } from './worklets/processors/envelopeProcessor';
import { feedbackDelayProcessor } from './worklets/processors/feedbackDelayProcessor';
import { ladderProcessor } from './worklets/processors/ladderProcessor';
import { lfoProcessor } from './worklets/processors/lfoProcessor';
import { pulseOscillatorProcessor } from './worklets/processors/pulseOscillatorProcessor';
import { shapeProcessor } from './worklets/processors/shapeProcessor';
import { supersawOscillatorProcessor } from './worklets/processors/supersawOscillatorProcessor';
import { transientProcessor } from './worklets/processors/transientProcessor';
import { AudioContext } from 'react-native-audio-api';
import { createSynchronizable } from 'react-native-worklets';
import { audioSleep, toggleEffectDemo } from './strudelSetup';
import { AudioWorkletNode, installWebAudioShim } from './worklets/webAudioShim';
import { setNativeShapersEnabled } from './worklets/nativeShapers';
import { setNativeKernelsEnabled } from './worklets/nativeKernels';
import type { WorkletProcessorModule } from './worklets/types';

const SAMPLE_RATE = 48000;
const FRAMES = 128;
const BUDGET_MS = (FRAMES / SAMPLE_RATE) * 1000;
const WARMUP_BLOCKS = 300;
const MEASURE_BLOCKS = 3000;

interface Case {
  name: string;
  module: WorkletProcessorModule<any>;
  options?: Record<string, unknown>;
  params?: Record<string, number>;
}

const ACTIVE = { begin: 0, end: 1e9 };

const cases: Case[] = [
  { name: 'crush', module: crushProcessor, params: { crush: 4 } },
  { name: 'coarse', module: coarseProcessor, params: { coarse: 8 } },
  { name: 'shape', module: shapeProcessor, params: { shape: 0.5, postgain: 0.8 } },
  ...['scurve', 'soft', 'hard', 'cubic', 'diode', 'asym', 'fold', 'sinefold', 'chebyshev'].map((algorithm) => ({
    name: `distort (${algorithm})`,
    module: distortProcessor,
    options: { algorithm },
    params: { distort: 2, postgain: 0.6 },
  })),
  {
    name: 'transient',
    module: transientProcessor,
    options: { ...ACTIVE, attack: 1, sustain: -1 },
  },
  { name: 'djf (lowpass)', module: djfProcessor, params: { value: 0.2 } },
  { name: 'ladder filter', module: ladderProcessor, params: { frequency: 800, q: 4, drive: 1 } },
  { name: 'feedback delay', module: feedbackDelayProcessor, params: { delayTime: 0.25, feedback: 0.5, wet: 1 } },
  { name: 'compressor', module: compressorProcessor, params: { threshold: -30, knee: 10, ratio: 8 } },
  { name: 'lfo (source)', module: lfoProcessor, params: { ...ACTIVE, frequency: 5, depth: 1 } },
  { name: 'envelope (source)', module: envelopeProcessor, params: { ...ACTIVE } },
  { name: 'pulse oscillator', module: pulseOscillatorProcessor, params: { ...ACTIVE, frequency: 220, pulsewidth: 0.5 } },
  { name: 'supersaw (5 voices)', module: supersawOscillatorProcessor, params: { ...ACTIVE, frequency: 220, voices: 5 } },
  { name: 'supersaw (9 voices)', module: supersawOscillatorProcessor, params: { ...ACTIVE, frequency: 220, voices: 9 } },
];

function now(): number {
  return globalThis.performance?.now ? globalThis.performance.now() : Date.now();
}

function makeBuffers(): { input: Float32Array[]; output: Float32Array[] } {
  const input = [new Float32Array(FRAMES), new Float32Array(FRAMES)];
  for (let n = 0; n < FRAMES; n++) {
    const saw = ((n * 220) / SAMPLE_RATE) % 1;
    input[0][n] = (saw * 2 - 1) * 0.5;
    input[1][n] = input[0][n];
  }
  return { input, output: [new Float32Array(FRAMES), new Float32Array(FRAMES)] };
}

function runCase(c: Case): number {
  const { module } = c;
  const params: Record<string, number> = {};
  for (const d of module.parameterDescriptors) params[d.name] = d.defaultValue;
  Object.assign(params, c.params);
  const state = module.createState(SAMPLE_RATE, c.options);
  const { input, output } = makeBuffers();
  const inputs = module.kind === 'source' ? [] : input;
  let t = 1;
  for (let i = 0; i < WARMUP_BLOCKS; i++, t += FRAMES / SAMPLE_RATE) {
    module.process(state, inputs, output, params, FRAMES, SAMPLE_RATE, t);
  }
  const start = now();
  for (let i = 0; i < MEASURE_BLOCKS; i++, t += FRAMES / SAMPLE_RATE) {
    module.process(state, inputs, output, params, FRAMES, SAMPLE_RATE, t);
  }
  return (now() - start) / MEASURE_BLOCKS;
}

function timeMs(fn: () => void, repeats = 5): number {
  fn();
  const start = now();
  for (let i = 0; i < repeats; i++) fn();
  return (now() - start) / repeats;
}

// Same loops as superdough's noise.mjs getNoiseBuffer (2 seconds, mono) and reverbGen.generateReverb (per channel).
function noiseBenchmarks(): { name: string; ms: number }[] {
  const size = 2 * SAMPLE_RATE;
  const out = new Float32Array(size);
  const gens: Record<string, () => void> = {
    'noise: white (2s buffer)': () => {
      for (let i = 0; i < size; i++) out[i] = Math.random() * 2 - 1;
    },
    'noise: brown (2s buffer)': () => {
      let last = 0;
      for (let i = 0; i < size; i++) {
        const w = Math.random() * 2 - 1;
        out[i] = (last + 0.02 * w) / 1.02;
        last = out[i];
      }
    },
    'noise: pink (2s buffer)': () => {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < size; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      }
    },
    'noise: crackle (2s buffer, regenerated EVERY note)': () => {
      for (let i = 0; i < size; i++) out[i] = Math.random() < 0.0002 ? Math.random() * 2 - 1 : 0;
    },
    'reverb IR generation (0.9s x 2ch, one-time)': () => {
      const total = Math.round(0.9 * SAMPLE_RATE);
      const decayBase = Math.pow(1 / 1000, 1 / Math.round(0.6 * SAMPLE_RATE));
      const chan = new Float32Array(total);
      for (let ch = 0; ch < 2; ch++) for (let j = 0; j < total; j++) chan[j] = (Math.random() * 2 - 1) * Math.pow(decayBase, j);
    },
  };
  return Object.entries(gens).map(([name, fn]) => ({ name, ms: timeMs(fn) }));
}

export async function runEffectBenchmark(onLine: (line: string) => void): Promise<void> {
  const emit = (line: string): void => {
    console.log(`[BENCH] ${line}`);
    onLine(line);
  };
  emit(`budget per 128-frame block: ${BUDGET_MS.toFixed(2)} ms (${MEASURE_BLOCKS} blocks each, 1 voice, stereo)`);

  const results: { name: string; ms: number }[] = [];
  for (const c of cases) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    try {
      results.push({ name: c.name, ms: runCase(c) });
    } catch (err) {
      emit(`${c.name}: FAILED ${String(err)}`);
    }
  }
  results.sort((a, b) => b.ms - a.ms);
  results.forEach(({ name, ms }) => {
    emit(`${name.padEnd(28)} ${(ms * 1000).toFixed(0).padStart(6)} us/block  ${((ms / BUDGET_MS) * 100).toFixed(1).padStart(5)}% of budget`);
  });

  emit('--- one-time / per-note JS-thread costs (not audio thread) ---');
  for (const { name, ms } of noiseBenchmarks()) {
    emit(`${name.padEnd(48)} ${ms.toFixed(1)} ms`);
  }
  emit('done');
}

// Same processors, but the timing loop runs INSIDE an audio-runtime worklet callback (back-to-back calls in one
// callback, warm caches). Compare with runEffectBenchmark (JS thread) and the live [CALLBACK-COST] numbers to
// tell "audio-runtime Hermes is slow" apart from "real-time cadence (cold caches, low CPU clock) is slow".
export async function runAudioRuntimeBenchmark(onLine: (line: string) => void): Promise<void> {
  const emit = (line: string): void => {
    console.log(`[BENCH-AUDIO] ${line}`);
    onLine(line);
  };
  const names = ['coarse', 'crush', 'shape', 'distort (soft)', 'distort (chebyshev)', 'transient', 'djf (lowpass)', 'ladder filter'];
  const picked = cases.filter((c) => names.includes(c.name));
  emit('runs the loop inside the audio-thread worklet runtime (each case blocks audio ~0.5s)');
  for (const c of picked) {
    const ctx = new AudioContext();
    const params: Record<string, number> = {};
    for (const d of c.module.parameterDescriptors) params[d.name] = d.defaultValue;
    Object.assign(params, c.params);
    const state = c.module.createState(SAMPLE_RATE, c.options);
    const process = c.module.process;
    const result = createSynchronizable(-1);
    const coldFirst = createSynchronizable(-1);
    const localResult = createSynchronizable(-1);
    const done = createSynchronizable(0);
    const node = ctx.createWorkletProcessingNode((inputData, outputData, frames, currentTime) => {
      'worklet';
      if (done.getBlocking() === 1) return;
      done.setBlocking(1);
      try {
        const a = performance.now();
        process(state, inputData, outputData, params, frames, 48000, 1);
        const b = performance.now();
        coldFirst.setBlocking((b - a) * 1000);
        const start = performance.now();
        const N = 1000;
        for (let i = 0; i < N; i++) process(state, inputData, outputData, params, frames, 48000, 1 + i * 0.00267);
        result.setBlocking(((performance.now() - start) * 1000) / N);

        // Variant: same work on ordinary worklet-local typed arrays (copy in, process, copy out).
        const localIn = [new Float32Array(frames), new Float32Array(frames)];
        const localOut = [new Float32Array(frames), new Float32Array(frames)];
        const start2 = performance.now();
        for (let i = 0; i < N; i++) {
          localIn[0].set(inputData[0]);
          localIn[1].set(inputData[inputData.length > 1 ? 1 : 0]);
          process(state, localIn, localOut, params, frames, 48000, 1 + i * 0.00267);
          outputData[0].set(localOut[0]);
          if (outputData.length > 1) outputData[1].set(localOut[1]);
        }
        localResult.setBlocking(((performance.now() - start2) * 1000) / N);
      } catch {
        result.setBlocking(-2);
      }
    }, 'AudioRuntime');
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 220;
    osc.connect(node);
    node.connect(ctx.destination);
    osc.start();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    emit(`${c.name.padEnd(24)} warm loop ${result.getBlocking().toFixed(0)} us/block   with local buffers ${localResult.getBlocking().toFixed(0)} us/block   first call ${coldFirst.getBlocking().toFixed(0)} us`);
    osc.stop();
    await ctx.close();
  }
  emit('done');
}

// Plays each effect demo alone for a few seconds so the per-callback cost instrumentation in webAudioShim
// ([CALLBACK-COST] log lines) captures real live numbers. Fully automatic.
export async function runLiveDemoSequence(): Promise<void> {
  const ids = [
    'effect-coarse',
    'effect-crush',
    'effect-shape',
    'effect-distort',
    'effect-transient',
    'effect-djf',
    'effect-compressor',
    'effect-tremolo',
    'effect-delay',
  ];
  for (const id of ids) {
    console.log(`[AUTO-BENCH] live demo ${id}`);
    try {
      await toggleEffectDemo(id);
      await audioSleep(8000);
      await toggleEffectDemo(id);
    } catch (err) {
      console.log(`[AUTO-BENCH] live demo ${id} failed`, err);
    }
    await audioSleep(1000);
  }
  console.log('[AUTO-BENCH] live sequence done');
}

export async function runAutoBenchmark(): Promise<void> {
  console.log('[AUTO-BENCH] start');
  await runEffectBenchmark(() => {});
  await runAudioRuntimeBenchmark(() => {});
  await runLiveDemoSequence();
  console.log('[AUTO-BENCH] ALL DONE');
}

// Level/shape check: a 0.3-amplitude sine through the native (WaveShaper) and JS (worklet) versions of shape/distort,
// measured with an analyser, next to what the processor math predicts for the same sine.
export async function runShaperComparison(): Promise<void> {
  const cfgs: { label: string; name: 'shape-processor' | 'distort-processor' | 'coarse-processor'; algorithm?: string; amount: number }[] = [
    { label: 'shape 0.5', name: 'shape-processor', amount: 0.5 },
    { label: 'distort 0.6 (scurve)', name: 'distort-processor', amount: 0.6 },
    { label: 'distort 3 fold', name: 'distort-processor', algorithm: 'fold', amount: 3 },
    { label: 'coarse 8', name: 'coarse-processor', amount: 8 },
  ];
  const stats = (data: ArrayLike<number>): string => {
    let peak = 0;
    let sum = 0;
    let held = 0;
    for (let i = 0; i < data.length; i++) {
      peak = Math.max(peak, Math.abs(data[i]));
      sum += data[i] * data[i];
      if (i > 0 && data[i] === data[i - 1]) held++;
    }
    return `peak=${peak.toFixed(3)} rms=${Math.sqrt(sum / data.length).toFixed(3)} held=${(held / data.length).toFixed(3)}`;
  };
  for (const cfg of cfgs) {
    // expected, from the processor math itself
    const N = 2048;
    const inp = new Float32Array(N).map((_, i) => 0.3 * Math.sin((2 * Math.PI * 220 * i) / 48000));
    const exp = new Float32Array(N);
    if (cfg.name === 'shape-processor') {
      shapeProcessor.process(null, [inp], [exp], { shape: cfg.amount, postgain: 1 }, N, 48000, 0);
    } else if (cfg.name === 'coarse-processor') {
      for (let b = 0; b < N; b += 128) {
        coarseProcessor.process(null, [inp.subarray(b, b + 128)], [exp.subarray(b, b + 128)], { coarse: cfg.amount }, 128, 48000, 0);
      }
    } else {
      const st = distortProcessor.createState(48000, { algorithm: cfg.algorithm });
      distortProcessor.process(st, [inp], [exp], { distort: cfg.amount, postgain: 1 }, N, 48000, 0);
    }
    console.log(`[SHAPER-CHECK] ${cfg.label} expected ${stats(exp)}`);
    for (const native of [true, false]) {
      setNativeShapersEnabled(native);
      setNativeKernelsEnabled(native);
      const ctx = new AudioContext();
      installWebAudioShim(ctx);
      const osc = ctx.createOscillator();
      osc.frequency.value = 220;
      const amp = ctx.createGain();
      amp.gain.value = 0.3;
      const node = new AudioWorkletNode(ctx, cfg.name, cfg.algorithm ? { processorOptions: { algorithm: cfg.algorithm } } : undefined) as any;
      node.parameters.get(cfg.name === 'shape-processor' ? 'shape' : cfg.name === 'coarse-processor' ? 'coarse' : 'distort').value = cfg.amount;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      const mute = ctx.createGain();
      mute.gain.value = 0;
      osc.connect(amp);
      amp.connect(node);
      node.connect(analyser);
      analyser.connect(mute);
      mute.connect(ctx.destination);
      osc.start();
      await new Promise((resolve) => setTimeout(resolve, 600));
      const data = new Float32Array(2048);
      analyser.getFloatTimeDomainData(data);
      console.log(`[SHAPER-CHECK] ${cfg.label} ${native ? 'NATIVE' : 'JS    '} measured ${stats(data)}`);
      osc.stop();
      await ctx.close();
    }
  }
  setNativeShapersEnabled(true);
  setNativeKernelsEnabled(true);
  console.log('[SHAPER-CHECK] done');
}
