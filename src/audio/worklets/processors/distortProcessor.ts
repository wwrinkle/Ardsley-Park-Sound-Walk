// Real-time port of superdough's DistortProcessor (worklets.mjs), including
// its 9 waveshaping algorithms (helpers.mjs's distortionAlgorithms: scurve,
// soft, hard, cubic, diode, asym, fold, sinefold, chebyshev). Registered in
// webAudioShim.ts as 'distort-processor'.
//
// The original selects an algorithm FUNCTION at construction time
// (`this.algorithm = getDistortionAlgorithm(processorOptions.algorithm)`)
// and calls it per-sample. Storing a function reference in state and
// calling it from `process` would reintroduce exactly the "closure over a
// value that isn't itself self-contained" risk documented in
// webAudioShim.ts's header — so instead, the algorithm is resolved to a
// plain number index once (JS thread, at construction), and `process`
// switches on that index with every algorithm's math inlined as nested
// functions in its own body (self-contained, matches crush/ladder's
// confirmed-working shape).

import type { WorkletProcessorModule } from '../types';

const ALGORITHM_NAMES = ['scurve', 'soft', 'hard', 'cubic', 'diode', 'asym', 'fold', 'sinefold', 'chebyshev'];

function resolveAlgorithmIndex(algorithm: unknown): number {
  if (typeof algorithm === 'number') {
    return ((algorithm % ALGORITHM_NAMES.length) + ALGORITHM_NAMES.length) % ALGORITHM_NAMES.length;
  }
  if (typeof algorithm === 'string') {
    const index = ALGORITHM_NAMES.indexOf(algorithm);
    return index === -1 ? 0 : index;
  }
  return 0;
}

interface DistortState {
  algorithmIndex: number;
}

export const distortProcessor: WorkletProcessorModule<DistortState> = {
  kind: 'effect',
  parameterDescriptors: [
    { name: 'distort', defaultValue: 0 },
    { name: 'postgain', defaultValue: 1 },
  ],

  createState: (_sampleRate, processorOptions) => ({
    algorithmIndex: resolveAlgorithmIndex(processorOptions?.algorithm),
  }),

  process: (state, input, output, params, framesToProcess) => {
    'worklet';

    const squash = (x: number): number => x / (1 + x);
    const mod = (n: number, m: number): number => ((n % m) + m) % m;
    const soft = (x: number, k: number): number => Math.tanh(x * (1 + k));
    const fold = (x: number, k: number): number => {
      const y = (1 + 0.5 * k) * x;
      const window = mod(y + 1, 4);
      return 1 - Math.abs(window - 2);
    };

    const applyAlgorithm = (x: number, k: number): number => {
      switch (state.algorithmIndex) {
        case 0: // scurve
          return ((1 + k) * x) / (1 + k * Math.abs(x));
        case 1: // soft
          return soft(x, k);
        case 2: // hard
          return Math.min(Math.max((1 + k) * x, -1), 1);
        case 3: { // cubic
          const t = squash(Math.log1p(k));
          const cubic = (x - (t / 3) * x * x * x) / (1 - t / 3);
          return soft(cubic, k);
        }
        case 4: // diode
        case 5: { // asym (diode with asym=true)
          const asym = state.algorithmIndex === 5;
          const g = 1 + 2 * k;
          const t = squash(Math.log1p(k));
          const bias = 0.07 * t;
          const pos = soft(x + bias, 2 * k);
          const neg = soft(asym ? bias : -x + bias, 2 * k);
          const y = pos - neg;
          const sech = 1 / Math.cosh(g * bias);
          const sech2 = sech * sech;
          const denom = Math.max(1e-8, (asym ? 1 : 2) * g * sech2);
          return soft(y / denom, k);
        }
        case 6: // fold
          return fold(x, k);
        case 7: // sinefold
          return Math.sin((Math.PI / 2) * fold(x, k));
        case 8: { // chebyshev
          const kl = 10 * Math.log1p(k);
          let tnm1 = 1;
          let tnm2 = x;
          let tn = 0;
          let y = 0;
          for (let i = 1; i < 64; i++) {
            if (i < 2) {
              y += i === 0 ? tnm1 : tnm2;
              continue;
            }
            tn = 2 * x * tnm1 - tnm2;
            tnm2 = tnm1;
            tnm1 = tn;
            if (i % 2 === 0) {
              y += Math.min((1.3 * kl) / i, 2) * tn;
            }
          }
          return soft(y, kl / 20);
        }
        default:
          return x;
      }
    };

    const postgain = Math.min(Math.max(params.postgain, 0.001), 1);
    const shape = Math.expm1(params.distort);

    for (let channel = 0; channel < output.length; channel++) {
      const inChannel = input[channel];
      const outChannel = output[channel];
      for (let n = 0; n < framesToProcess; n++) {
        outChannel[n] = postgain * applyAlgorithm(inChannel[n], shape);
      }
    }
  },
};
