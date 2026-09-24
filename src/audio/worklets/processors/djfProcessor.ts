// Real-time port of superdough's DJFProcessor (worklets.mjs) — a single-knob
// "DJ filter" (mixer-style crossfade filter): center = bypass, one direction
// sweeps toward low-pass (thins down to just the bassline), the other toward
// high-pass (strips the bass, leaves a thin/tinny sound). Registered in
// webAudioShim.ts under the same processor name superdough uses:
// 'djf-processor'.
//
// State (one running two-pole filter per channel) is created once per
// constructed node via createState() — matches the original's constructor(),
// and the same "grow the state array lazily as channels appear" pattern
// ladderProcessor.ts already uses, since channel count isn't known until the
// first process call.
//
// `process` is fully self-contained — the original's sibling top-level
// `TwoPoleFilter` class and `clamp`/`blockSize`/`PI`/`INVSR` module-level
// consts are all inlined into process()'s own body, matching the established
// rule (see CLAUDE.md's worklet-crash section): a reference from inside
// process() to a sibling top-level binding in the same module doesn't cross
// the worklet runtime boundary safely, only true globals (Math.*) and
// values captured from an *enclosing* scope do. Uses framesToProcess rather
// than the original's hardcoded blockSize=128, since react-native-audio-api
// doesn't guarantee that exact block size.

import type { WorkletProcessorModule } from '../types';

interface TwoPoleFilterState {
  s0: number;
  s1: number;
}

export const djfProcessor: WorkletProcessorModule<TwoPoleFilterState[]> = {
  kind: 'effect',
  parameterDescriptors: [{ name: 'value', defaultValue: 0.5 }],

  createState: () => [],

  process: (channels, input, output, params, framesToProcess, sampleRate, _currentTime) => {
    'worklet';

    // Same two-pole state-variable filter as the original's TwoPoleFilter
    // class, nested here instead of declared as a sibling class.
    const updateFilter = (state: TwoPoleFilterState, s: number, cutoff: number, resonance: number): number => {
      const clampedResonance = Math.min(Math.max(resonance, 0), 1);
      const clampedCutoff = Math.min(Math.max(cutoff, 0), sampleRate / 2 - 1);
      const c = Math.min(Math.max(2 * Math.sin(clampedCutoff * Math.PI * (1 / sampleRate)), 0), 1.14);
      const r = Math.pow(0.5, 8 * clampedResonance + 1);
      const mrc = 1 - r * c;
      state.s0 = mrc * state.s0 - c * state.s1 + c * s;
      state.s1 = mrc * state.s1 + c * state.s0;
      return state.s1;
    };

    while (channels.length < output.length) {
      channels.push({ s0: 0, s1: 0 });
    }

    const value = Math.min(Math.max(params.value, 0), 1);
    let filterType: 'none' | 'lopass' | 'hipass' = 'none';
    let v = 1;
    if (value > 0.51) {
      filterType = 'hipass';
      v = (value - 0.5) * 2;
    } else if (value < 0.49) {
      filterType = 'lopass';
      v = value * 2;
    }
    const cutoff = Math.pow(v * 11, 4);

    for (let channel = 0; channel < output.length; channel++) {
      const state = channels[channel];
      const inChannel = input[channel];
      const outChannel = output[channel];

      for (let n = 0; n < framesToProcess; n++) {
        if (filterType === 'none') {
          outChannel[n] = inChannel[n];
        } else {
          const lowpassed = updateFilter(state, inChannel[n], cutoff, 0.1);
          outChannel[n] = filterType === 'lopass' ? lowpassed : inChannel[n] - lowpassed;
        }
      }
    }
  },
};
