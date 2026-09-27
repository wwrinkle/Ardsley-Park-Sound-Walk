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
