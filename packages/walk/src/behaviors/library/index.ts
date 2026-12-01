import * as Tone from 'tone';
import { createBrownBed } from '../../noise/brownBed';
import type { Behavior } from '../types';
import {
  BASS_BARS,
  bassEvents,
  brownHits,
  EIGHTH_S,
  melodyHoldS,
  melodyNotes,
  melodyPan,
  melodyStep,
  rideHits,
  THEME,
  themeLevel,
} from './theme';
import createVoices from './voices';

// How quickly the theme's level follows the distance, in seconds: the fixes come about once a second.
const LEVEL_RAMP_S = 0.5;

const library: Behavior = {
  id: 'library',
  name: 'Library',
  description:
    'The south corner of the park, at Maple and Jefferson, up to the playground. Library Box is in the middle of the ' +
    'path circle. A bed of brown noise throughout; the harpsichord theme fades in from 50 m of Library Box to full ' +
    'within 5 m.',
  points: [{ id: 'library-box', name: 'Library Box', kind: 'distance' }],
  samples: () => ({ harpsichord: [...new Set([...melodyNotes(), ...bassEvents().map((e) => e.midi)])] }),
  sound: (context, output) => {
    const bed = createBrownBed(output);
    // The theme plays through its own gain, which follows the distance; the bed doesn't.
    const theme = new Tone.Gain(themeLevel(context.points['library-box']?.distance)).connect(output);
    const voices = createVoices(theme);
    const transport = Tone.getTransport();
    // Which of its steps a line is on at `time`, counting from 0 on the transport.
    const stepAt = (time: number, stepS: number) => Math.round(transport.getSecondsAtTime(time) / stepS);

    const lines = [
      new Tone.Loop((time) => {
        const step = stepAt(time, EIGHTH_S);
        for (const midi of melodyStep(step)) voices.melody(midi, melodyHoldS, time, melodyPan(step));
      }, EIGHTH_S),
      new Tone.Part({
        events: bassEvents(),
        loop: true,
        loopEnd: BASS_BARS * THEME.barS,
        callback: (time, e) => voices.bass(e.midi, e.holdS, time),
      }),
      new Tone.Loop((time) => {
        for (const offsetS of brownHits(stepAt(time, THEME.barS))) voices.brown(EIGHTH_S, time + offsetS);
      }, THEME.barS),
      new Tone.Loop((time) => {
        for (const [offsetS, pan] of rideHits()) voices.ride(time + offsetS, pan);
      }, THEME.barS),
    ];
    for (const line of lines) line.start(0);

    return {
      update: ({ points }) => {
        theme.gain.rampTo(themeLevel(points['library-box']?.distance), LEVEL_RAMP_S);
      },
      dispose: () => {
        for (const line of lines) line.dispose();
        voices.dispose();
        theme.dispose();
        bed.dispose();
      },
    };
  },
};

export default library;
