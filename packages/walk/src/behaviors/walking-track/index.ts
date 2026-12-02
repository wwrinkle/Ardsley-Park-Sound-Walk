import * as Tone from 'tone';
import type { Behavior, BehaviorContext } from '../types';
import {
  BAR_S,
  createLapSequence,
  INTERSTITIAL_KICKS,
  INTERSTITIAL_STEPS,
  interstitialNotes,
  LAP_THEMES,
  lapSamples,
} from './pattern';
import createVoices from './voices';

export const TRACK_CENTER = 'track-center';

const lapsOf = ({ points }: BehaviorContext) => points[TRACK_CENTER]?.laps?.laps ?? 0;

const walkingTrack: Behavior = {
  id: 'walking-track',
  name: 'Walking track',
  description:
    'The walking path round the baseball, softball and soccer fields: a ring following the path, with the fields cut ' +
    'out as a hole. The track center counts laps, and each of the first three has its own theme (stubs, silent for ' +
    'now); from the fourth on, the third lap\'s theme keeps playing. Entering, a bit-crushed voice says "Lap one". ' +
    'Finishing the first or second lap stops the theme for an interstitial (a kick, and bird tweet and sitar in G♭ ' +
    'major), then the voice says the new lap. Everything starts on the bar.',
  points: [{ id: TRACK_CENTER, name: 'Track center', kind: 'lap' }],
  samples: lapSamples,
  sound: (context, output) => {
    const voices = createVoices(output);
    const sequence = createLapSequence(lapsOf(context));
    const stepS = BAR_S / INTERSTITIAL_STEPS;
    const notes = interstitialNotes();

    const bars = new Tone.Loop((time) => {
      const section = sequence.nextBar();
      if (section.kind === 'announce') {
        voices.announce(section.lap, time);
      } else if (section.kind === 'interstitial') {
        notes.forEach((midi, step) => voices.interstitialNote(midi, stepS, time + step * stepS));
        for (const step of INTERSTITIAL_KICKS) voices.kick(time + step * stepS);
      } else {
        const theme = LAP_THEMES[section.theme];
        const themeStepS = BAR_S / theme.stepsPerBar;
        for (const note of theme.notes)
          voices.theme(note.pack, note.midi, note.length * themeStepS, time + note.step * themeStepS);
      }
    }, BAR_S).start(0);

    return {
      update: (next) => sequence.setLaps(lapsOf(next)),
      dispose: () => {
        bars.dispose();
        voices.dispose();
      },
    };
  },
};

export default walkingTrack;
