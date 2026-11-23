// The bed of brown noise under benches and the tennis courts. Its texture comes from one 2-second noise loop heard as
// many overlapping copies, a sixteenth of the loop apart, each swelling slowly and dying away over about 3 seconds. The
// copies reinforce each other 8 times a second, which gives the bed its soft flutter.
//
// Playing those copies as voices would keep about 26 running at once. Their sum repeats with the loop, so it's worked
// out once into a single buffer, and a slow LFO does the 8-second swell.
import * as Tone from 'tone';
import type { ZoneOutput } from '../types';

const LOOP_S = 2;
const COPIES_PER_LOOP = 16;
const STEP_S = LOOP_S / COPIES_PER_LOOP;
const SWELL_S = 3;
const HOLD_S = 0.25;
const FADE_S = 3;
const LEVEL = 0.3;
// The swell's range and period.
const SWELL_MIN = 0.1;
const SWELL_MAX = 0.6;
const SWELL_PERIOD_S = 8;

// How loud one copy is, `age` seconds after it starts.
export function copyLevel(age: number): number {
  const peak = HOLD_S / SWELL_S;
  if (age < HOLD_S) return age / SWELL_S;
  return Math.max(0, peak * (1 - (age - HOLD_S) / FADE_S));
}

const copyAges = () => {
  const count = Math.ceil((HOLD_S + FADE_S) / STEP_S);
  return Array.from({ length: count }, (_, i) => (i + 0.5) * STEP_S);
};

// Each copy's weight in the sum, by its place in the loop.
export function loopWeights(): number[] {
  const weights = new Array<number>(COPIES_PER_LOOP).fill(0);
  copyAges().forEach((age, i) => (weights[i % COPIES_PER_LOOP] += copyLevel(age)));
  return weights;
}

// The overlapping copies smooth the swell and delay it: how much of its depth is left, and by how many seconds.
export function swellResponse(): { depth: number; lagS: number } {
  const w = (2 * Math.PI) / SWELL_PERIOD_S;
  let total = 0;
  let re = 0;
  let im = 0;
  for (const age of copyAges()) {
    const level = copyLevel(age);
    total += level;
    re += level * Math.cos(w * age);
    im += level * Math.sin(w * age);
  }
  return { depth: Math.hypot(re, im) / total, lagS: Math.atan2(im, re) / w };
}

// The sum of the copies of one noise loop. Exactly COPIES_PER_LOOP steps long, so the copies line up.
export function bedSamples(sampleRate: number, random: () => number = Math.random): Float32Array {
  const step = Math.round(STEP_S * sampleRate);
  const length = step * COPIES_PER_LOOP;
  const noise = new Float32Array(length);
  let last = 0;
  // Twice round, so the loop's end meets its start.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < length; i++) {
      last = (last + 0.02 * (random() * 2 - 1)) / 1.02;
      noise[i] = last;
    }
  }
  const weights = loopWeights();
  const bed = new Float32Array(length);
  for (let r = 0; r < COPIES_PER_LOOP; r++) {
    const weight = weights[r];
    const offset = r * step;
    for (let i = 0; i < length; i++) {
      const from = i - offset;
      bed[i] += weight * noise[from < 0 ? from + length : from];
    }
  }
  return bed;
}

// Worked out once per sample rate: it's a few million operations, and every zone with this bed shares it.
const beds = new Map<number, Float32Array>();
function bedFor(sampleRate: number) {
  let bed = beds.get(sampleRate);
  if (!bed) {
    bed = bedSamples(sampleRate);
    beds.set(sampleRate, bed);
  }
  return bed;
}

export function createBrownBed(output: ZoneOutput): { dispose: () => void } {
  const buffer = new Tone.ToneAudioBuffer().fromArray(bedFor(Tone.getContext().sampleRate));
  const player = new Tone.Player({ url: buffer, loop: true });
  const level = new Tone.Gain(0);
  player.chain(level, output);

  const { depth, lagS } = swellResponse();
  const middle = (SWELL_MIN + SWELL_MAX) / 2;
  const reach = ((SWELL_MAX - SWELL_MIN) / 2) * depth;
  // In step with the transport, wherever it is as the walker comes in.
  const turns = (Tone.getTransport().seconds - lagS) / SWELL_PERIOD_S;
  const swell = new Tone.LFO({
    frequency: 1 / SWELL_PERIOD_S,
    min: LEVEL * (middle - reach),
    max: LEVEL * (middle + reach),
    phase: 360 * (turns - Math.floor(turns)),
  });
  swell.connect(level.gain);
  swell.start();
  player.start();

  return {
    dispose: () => {
      swell.dispose();
      player.dispose();
      level.dispose();
      buffer.dispose();
    },
  };
}
