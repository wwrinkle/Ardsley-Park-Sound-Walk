import * as Tone from 'tone';
import { behindCutoffHz, pointDirection } from '../../music/direction';
import { distanceLevel } from '../../music/distanceLevel';
import { createSwellClock } from '../../music/swellClock';
import { createFieldBed } from '../../noise/field';
import type { Behavior, BehaviorContext } from '../types';
import {
  BAR_S,
  FADE_DB,
  FULL_M,
  KICKS,
  NOISE_HITS,
  NOISE_LENGTH,
  noiseGain,
  organNotes,
  SILENT_M,
  STEPS_PER_BAR,
  THEMES,
  themeNotesAt,
} from './pattern';
import createVoices from './voices';

export const themeLevel = (distanceM: number | null | undefined) => distanceLevel(distanceM, FULL_M, SILENT_M, FADE_DB);

// How quickly the themes follow the walker, in seconds: the fixes come about once a second.
const FOLLOW_S = 0.5;

const hockeyRink: Behavior = {
  id: 'hockey-rink',
  name: 'Hockey rink',
  description:
    "The hockey rink. The fields' bed of low-passed white noise, and over the whole rink a kick on every beat, " +
    'lowpassed into a big room, and bursts of driven white noise on the off-beats. At each of six points a rock ' +
    'organ theme in A minor whose tempo swells over sixteen bars, so the themes drift apart and back together. Each ' +
    'is full within 3 m of its point and fades out by 20 m, so you hear its neighbors under it, and all six from the ' +
    'middle of the rink, each ' +
    'panned to where its point is around you (from the way you are walking), muffled when it is behind you. The kick ' +
    'ducks the organs.',
  points: THEMES.map((t) => ({ id: t.id, name: t.name, kind: 'distance' as const })),
  samples: () => ({ rock_organ: organNotes() }),
  sound: (context, output) => {
    const bed = createFieldBed(output);
    const voices = createVoices(output);
    // The themes' levels as last set, so a silent one isn't played.
    const audible: Record<string, boolean> = {};
    const follow = ({ points, walk }: BehaviorContext, rampS: number) => {
      for (const theme of THEMES) {
        const point = points[theme.id];
        const level = themeLevel(point?.distance);
        const { pan, behind } = pointDirection(point?.bearing, point?.distance, walk.headingDeg);
        const channel = voices.channels[theme.id];
        channel.level.gain.rampTo(level, rampS);
        channel.panner.pan.rampTo(pan, rampS);
        channel.filter.frequency.rampTo(behindCutoffHz(behind), rampS);
        audible[theme.id] = level > 0;
      }
    };
    follow(context, 0);

    const clocks = THEMES.map((theme) =>
      createSwellClock({
        swell: theme.swell,
        stepsPerBar: STEPS_PER_BAR,
        onStep: (time, step, stepS) => {
          if (!audible[theme.id]) return;
          for (const note of themeNotesAt(theme, step))
            voices.organ(theme.id, note.midi, note.length * stepS * theme.clip, time);
        },
      }),
    );

    const transport = Tone.getTransport();
    const bars = new Tone.Loop((time) => {
      const bar = Math.round(transport.getSecondsAtTime(time) / BAR_S);
      for (const offset of KICKS) voices.kick(time + offset * BAR_S);
      for (const offset of NOISE_HITS)
        voices.noise(noiseGain(bar + offset), NOISE_LENGTH * BAR_S, time + offset * BAR_S);
    }, BAR_S).start(0);

    return {
      update: (next) => follow(next, FOLLOW_S),
      dispose: () => {
        bars.dispose();
        for (const clock of clocks) clock.dispose();
        voices.dispose();
        bed.dispose();
      },
    };
  },
};

export default hockeyRink;
