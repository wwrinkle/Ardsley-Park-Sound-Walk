// The behaviour registry: the names zone-data.json may use, and the parameters each one takes. The admin reads it for
// its dropdowns and parameter fields; parseZoneData checks every zone against it. What each behaviour plays (turning
// its parameters and the zone's level into Strudel) is added with playback.

export type ParamValue = number | string | boolean;

export type ParamSpec =
  | { type: 'number'; label: string; min: number; max: number; default: number }
  | { type: 'choice'; label: string; options: readonly string[]; default: string }
  | { type: 'boolean'; label: string; default: boolean };

export type BehaviourDefinition = {
  label: string;
  description: string;
  params: Record<string, ParamSpec>;
};

const NOTES = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'] as const;

export const BEHAVIOURS = {
  droneSwell: {
    label: 'Drone swell',
    description: 'A slow drone on one root note that swells with the zone level.',
    params: {
      root: { type: 'choice', label: 'Root note', options: NOTES, default: 'c' },
      octave: { type: 'number', label: 'Octave', min: 1, max: 5, default: 2 },
      gain: { type: 'number', label: 'Gain', min: 0, max: 1, default: 0.7 },
    },
  },
  testBeat: {
    label: 'Test beat',
    description: "The walker's audio check: drums and a filtered sawtooth line.",
    params: {
      gain: { type: 'number', label: 'Gain', min: 0, max: 1, default: 0.8 },
    },
  },
} satisfies Record<string, BehaviourDefinition>;

export type BehaviourName = keyof typeof BEHAVIOURS;
