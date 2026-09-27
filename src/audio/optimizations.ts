// Runtime on/off switches for the CPU savings listed in WEB_AUDIO_COVERAGE.md ("Savings left?"), so each can be
// A/B tested on a device independently, in one build. Code that implements a saving reads its switch at the point
// of use (or subscribes, when a running thing has to be swapped live, like the scheduler clock).

// One id per saving; each saving's commit adds its id here and its entry below.
export type OptimizationId = 'nativeClock' | 'reverbIrCache';

export interface OptimizationInfo {
  id: OptimizationId;
  label: string;
  description: string;
  defaultOn: boolean;
}

export const OPTIMIZATIONS: OptimizationInfo[] = [
  {
    id: 'nativeClock',
    label: 'Native scheduler clock',
    description:
      "Strudel's clock ticks come from a looping silent buffer source's native onPositionChanged event (no JS on the audio thread). Off = the original JS worklet clock, which runs Hermes on the audio thread every block. Check patterns still play in time with the screen locked.",
    defaultOn: true,
  },
  {
    id: 'reverbIrCache',
    label: 'Reverb IR cache',
    description:
      '.room() reuses a previously generated impulse response with the same parameters instead of regenerating it (about 5 ms of JS-thread work each time an orbit is created, e.g. every pattern start, and on every .roomsize/.roomlp change). Same sound. Off = superdough regenerates every time.',
    defaultOn: true,
  },
];

const enabled = new Map<OptimizationId, boolean>(OPTIMIZATIONS.map((o) => [o.id, o.defaultOn]));
const listeners = new Set<(id: OptimizationId, on: boolean) => void>();

export function isOptimizationEnabled(id: OptimizationId): boolean {
  return enabled.get(id) ?? false;
}

export function setOptimizationEnabled(id: OptimizationId, on: boolean): void {
  if (enabled.get(id) === on) return;
  enabled.set(id, on);
  console.log(`[OPT] ${id} = ${on ? 'on' : 'off'}`);
  listeners.forEach((listener) => listener(id, on));
}

export function subscribeOptimizations(listener: (id: OptimizationId, on: boolean) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
