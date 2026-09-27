/// <reference types="node" />
// Generates reference data for the C++ kernels: runs each JS processor (the spec) over deterministic input and writes
// params + input + expected output to a text file per case. `scripts/kernel-parity/run.sh` then runs the C++ kernels on the
// same data and compares sample by sample (desktop, no device needed). Output dir: $KERNEL_PARITY_OUT or
// <os tmpdir>/sw-kernel-parity.

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { KERNELS, buildKernelParams, type KernelEntry } from '../worklets/nativeKernels';

const SR = 48000;
const FRAMES = 128;
const BLOCKS = 60;
const T0 = 1.0;

let lcg = 12345;
function noise(): number {
  lcg = (Math.imul(lcg, 1664525) + 1013904223) >>> 0;
  return (lcg >>> 8) / 16777216 - 0.5;
}

interface Case {
  name: string;
  entryName: string;
  values?: Record<string, number>;
  options?: Record<string, unknown>;
  presetSupersawPhases?: number;
  blocks?: number;
}

const ACTIVE = { begin: 0, end: 1e9 };

const cases: Case[] = [
  { name: 'coarse_8', entryName: 'coarse-processor', values: { coarse: 8 } },
  { name: 'coarse_2p5', entryName: 'coarse-processor', values: { coarse: 2.5 } },
  { name: 'transient_a', entryName: 'transient-processor', options: { ...ACTIVE, attack: 1, sustain: -1 } },
  { name: 'transient_b', entryName: 'transient-processor', options: { ...ACTIVE, attack: 0.5, sustain: 0.3, sensitivity: 0.5, mix: 0.6, attackTime: 0.01, sustainTime: 0.2 } },
  { name: 'djf_lo', entryName: 'djf-processor', values: { value: 0.2 } },
  { name: 'djf_hi', entryName: 'djf-processor', values: { value: 0.8 } },
  { name: 'djf_bypass', entryName: 'djf-processor', values: { value: 0.5 } },
  { name: 'ladder_a', entryName: 'ladder-processor', values: { frequency: 800, q: 4, drive: 1 } },
  { name: 'ladder_b', entryName: 'ladder-processor', values: { frequency: 3000, q: 8, drive: 0.69 } },
  { name: 'delay_a', entryName: 'feedback-delay', values: { delayTime: 0.02, feedback: 0.6, wet: 1 } },
  { name: 'compressor_a', entryName: 'compressor', values: { threshold: -30, knee: 10, ratio: 8 } },
  { name: 'compressor_b', entryName: 'compressor', values: { threshold: -12, knee: 0, ratio: 20, attack: 0.001, release: 0.05 } },
  ...[0, 1, 2, 3, 4, 6].map((shape) => ({
    name: `lfo_shape${shape}`,
    entryName: 'lfo-processor',
    values: { ...ACTIVE, frequency: 5, depth: 0.8, dcoffset: 0.1, shape, skew: shape === 6 ? 0.05 : 0.3 },
  })),
  { name: 'envelope_a', entryName: 'envelope-processor', values: { begin: 0.999, end: 1.2, attack: 0.005, decay: 0.05, sustain: 0.3, release: 0.05, depth: 1 } },
  { name: 'envelope_curved', entryName: 'envelope-processor', values: { begin: 0.999, end: 1.2, attack: 0.02, decay: 0.05, sustain: 0.5, release: 0.05, attackCurve: 0.5, decayCurve: -0.5, depth: 0.7 } },
  { name: 'pulse_a', entryName: 'pulse-oscillator', values: { ...ACTIVE, frequency: 220, pulsewidth: 0.5 } },
  { name: 'pulse_b', entryName: 'pulse-oscillator', values: { ...ACTIVE, frequency: 440, detune: 50, pulsewidth: -0.3 } },
  { name: 'supersaw_5', entryName: 'supersaw-oscillator', values: { ...ACTIVE, frequency: 220, voices: 5 }, presetSupersawPhases: 5 },
  { name: 'fdn_default', entryName: 'fdn-reverb', blocks: 400 },
  { name: 'fdn_short_dark', entryName: 'fdn-reverb', values: { decayTime: 0.4, lpFreqStart: 5000, lpFreqEnd: 400 }, blocks: 400 },
  { name: 'fdn_no_lowpass', entryName: 'fdn-reverb', values: { decayTime: 4, lpFreqStart: 0 }, blocks: 400 },
  { name: 'supersaw_9', entryName: 'supersaw-oscillator', values: { ...ACTIVE, frequency: 330, voices: 9, panspread: 0.8, freqspread: 0.4, detune: 30 }, presetSupersawPhases: 9 },
];

function fmt(a: Float32Array | number[]): string {
  return Array.from(a, (x) => Number(x).toPrecision(9)).join(' ');
}

test('write kernel parity references', () => {
  const outDir = process.env.KERNEL_PARITY_OUT ?? path.join(os.tmpdir(), 'sw-kernel-parity');
  fs.mkdirSync(outDir, { recursive: true });

  for (const c of cases) {
    const entry: KernelEntry = KERNELS[c.entryName];
    const params: Record<string, number> = {};
    for (const d of entry.module.parameterDescriptors) params[d.name] = c.values?.[d.name] ?? d.defaultValue;
    const state = entry.module.createState(SR, c.options);

    if (c.presetSupersawPhases) {
      // Mirror the C++ kernel's LCG so the (otherwise random) initial voice phases are identical.
      let rng = 0x9e3779b9;
      const phases: number[] = [];
      for (let i = 0; i < c.presetSupersawPhases; i++) {
        rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
        phases.push((rng >>> 8) / 16777216);
      }
      (state as { phase: number[] }).phase = phases;
    }

    const kernelParams = buildKernelParams(entry, c.values, c.options);
    const isSource = entry.kind === 'source';
    const lines: string[] = [];
    const blocks = c.blocks ?? BLOCKS;
    lines.push(`${c.name} ${entry.id} ${isSource ? 1 : 0} 2 ${FRAMES} ${blocks} ${T0} ${FRAMES / SR} ${kernelParams.length}`);
    lines.push(kernelParams.map((x) => Number(x).toPrecision(17)).join(' '));

    for (let b = 0; b < blocks; b++) {
      const t = T0 + (b * FRAMES) / SR;
      const inL = new Float32Array(FRAMES);
      const inR = new Float32Array(FRAMES);
      for (let n = 0; n < FRAMES; n++) {
        const i = b * FRAMES + n;
        inL[n] = 0.6 * (((i * 220) / SR) % 1) * 2 - 0.6 + 0.2 * noise();
        inR[n] = 0.5 * Math.sin((2 * Math.PI * 330 * i) / SR) + 0.2 * noise();
      }
      const outL = new Float32Array(FRAMES);
      const outR = new Float32Array(FRAMES);
      entry.module.process(state, isSource ? [] : [inL, inR], [outL, outR], params, FRAMES, SR, t);
      if (!isSource) {
        lines.push(fmt(inL));
        lines.push(fmt(inR));
      }
      lines.push(fmt(outL));
      lines.push(fmt(outR));
    }
    fs.writeFileSync(path.join(outDir, `${c.name}.txt`), lines.join('\n') + '\n');
  }
  expect(fs.readdirSync(outDir).length).toBeGreaterThanOrEqual(cases.length);
});
