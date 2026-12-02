import * as Tone from 'tone';
import { distanceLevel } from '../../music/distanceLevel';
import { createFieldBed } from '../../noise/field';
import type { Behavior, BehaviorContext } from '../types';
import {
  BAR_S,
  DRONE_CLIP,
  DRONE_HIGH,
  DRONE_LOW,
  DRONE_PACKS,
  DRONE_PER_BAR,
  FADE_DB,
  FULL_M,
  NOISE_LINES,
  noiseBursts,
  SILENT_M,
} from './pattern';
import createVoices from './voices';

// Each goal's drone is a half step from the other's.
export const GOALS = [
  { id: 'soccer-goal-east', name: 'East goal', droneMidi: DRONE_LOW },
  { id: 'soccer-goal-west', name: 'West goal', droneMidi: DRONE_HIGH },
] as const;

// How quickly the goals' level follows the walker, in seconds: the fixes come about once a second.
const FOLLOW_S = 0.5;

// The goals' music is one sound, as loud as the nearer goal makes it and with that goal's drone. They're too far apart
// to be heard together. `goal` is the nearer goal's place in GOALS (0 when neither is placed).
export function goalLevel(distances: readonly (number | null | undefined)[]): { level: number; goal: number } {
  let best = { level: 0, goal: 0 };
  distances.forEach((d, goal) => {
    const level = distanceLevel(d, FULL_M, SILENT_M, FADE_DB);
    if (level > best.level) best = { level, goal };
  });
  return best;
}

const levelOf = ({ points }: BehaviorContext) => goalLevel(GOALS.map((goal) => points[goal.id]?.distance));

const soccerField: Behavior = {
  id: 'soccer-field',
  name: 'Soccer field',
  description:
    'The soccer field, inside the walking track. A bed of low-passed white noise, its level and pan swaying with the ' +
    'bar. Around each goal, stuttering bursts of driven, low-passed white noise over a sixteenth-note drone on A2 ' +
    '(rock organ and picked bass; B♭2 at the west goal): full within 15 ft of a goal, fading in from 30 ft. The ' +
    'middle has only the bed.',
  points: GOALS.map(({ id, name }) => ({ id, name, kind: 'distance' as const })),
  samples: () => Object.fromEntries(DRONE_PACKS.map((pack) => [pack, GOALS.map((goal) => goal.droneMidi)])),
  sound: (context, output) => {
    const bed = createFieldBed(output);
    let { level, goal } = levelOf(context);
    const goals = new Tone.Gain(level).connect(output);
    const voices = createVoices(goals);

    const bars = new Tone.Loop((time) => {
      if (level <= 0) return;
      NOISE_LINES.forEach((line, i) => {
        for (const at of noiseBursts(line)) voices.burst(i, BAR_S / line.perBar, time + at * BAR_S);
      });
      const stepS = BAR_S / DRONE_PER_BAR;
      for (let i = 0; i < DRONE_PER_BAR; i++) voices.drone(GOALS[goal].droneMidi, stepS * DRONE_CLIP, time + i * stepS);
    }, BAR_S).start(0);

    return {
      update: (next) => {
        ({ level, goal } = levelOf(next));
        goals.gain.rampTo(level, FOLLOW_S);
      },
      dispose: () => {
        bars.dispose();
        voices.dispose();
        goals.dispose();
        bed.dispose();
      },
    };
  },
};

export default soccerField;
