import * as Tone from 'tone';
import { createCrackleBed } from '../../noise/crackle';
import type { Behavior, BehaviorContext } from '../types';
import { BAR_S, dulcimerBar, dulcimerNotes, recorderBar, recorderNotes } from './theme';
import createVoices from './voices';

export const DARKEST_POINT = 'darkest-point';
// Within 15 ft of Darkest Point its theme plays, and there's no crackle.
export const THEME_M = 4.572;
// Where the woods overlap the walking track, the crackle's level (against 1 elsewhere). The track zone's own level
// fades it in and out at the track's edges.
export const TRACK_LEVEL = 0.4;
// How quickly the sound follows the walker, in seconds: the fixes come about once a second. Crossing THEME_M, the
// crackle and the theme crossfade over it.
const FOLLOW_S = 1;

const atDarkestPoint = (distanceM: number | null | undefined) => typeof distanceM === 'number' && distanceM < THEME_M;

// The crackle's level: 1 through the woods, lowered toward TRACK_LEVEL as the walking track plays, 0 at Darkest Point.
export function crackleLevel(darkestM: number | null | undefined, trackLevel: number): number {
  if (atDarkestPoint(darkestM)) return 0;
  return 1 - (1 - TRACK_LEVEL) * Math.min(1, Math.max(0, trackLevel));
}

const distanceOf = ({ points }: BehaviorContext) => points[DARKEST_POINT]?.distance;
const crackleOf = (context: BehaviorContext) =>
  crackleLevel(distanceOf(context), context.walk.zones['walking-track'] ?? 0);

const woods: Behavior = {
  id: 'woods',
  name: 'Woods',
  description:
    "From the park's edge on Meyer Avenue across the walking track, to its inner edge. Darkest Point marks the " +
    'darkest spot in the woods. A bed of crackle throughout, lowered where the woods overlap the walking track. ' +
    'Within 15 ft of Darkest Point the crackle gives way to its theme, in 3/4 at 100 BPM in D major: a dulcimer ' +
    'figure through a slowly moving low-pass, and a wandering, bit-crushed recorder line with gaps that come and go.',
  points: [{ id: DARKEST_POINT, name: 'Darkest Point', kind: 'distance' }],
  samples: () => ({ dulcimer: dulcimerNotes(), recorder: recorderNotes() }),
  sound: (context, output) => {
    const bed = createCrackleBed(output, crackleOf(context));
    let inTheme = atDarkestPoint(distanceOf(context));
    const theme = new Tone.Gain(inTheme ? 1 : 0).connect(output);
    const voices = createVoices(theme);

    const transport = Tone.getTransport();
    const bars = new Tone.Loop((time) => {
      if (!inTheme) return;
      const bar = Math.round(transport.getSecondsAtTime(time) / BAR_S);
      for (const n of dulcimerBar(bar)) voices.dulcimer(n.midi, n.length * BAR_S, n.cutoffHz, time + n.at * BAR_S);
      for (const n of recorderBar(bar)) voices.recorder(n.midi, n.length * BAR_S, n.bits, time + n.at * BAR_S);
    }, BAR_S).start(0);

    return {
      update: (next) => {
        bed.setLevel(crackleOf(next), FOLLOW_S);
        inTheme = atDarkestPoint(distanceOf(next));
        theme.gain.rampTo(inTheme ? 1 : 0, FOLLOW_S);
      },
      dispose: () => {
        bars.dispose();
        voices.dispose();
        theme.dispose();
        bed.dispose();
      },
    };
  },
};

export default woods;
