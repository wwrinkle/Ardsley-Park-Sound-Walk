import * as Tone from 'tone';
import { createFieldBed } from '../../noise/field';
import type { Behavior } from '../types';
import { CLIP, hatBeat, hatCutoffHz, organNotes, organStep, TEMPO } from './pattern';
import createVoices from './voices';

const baseballField: Behavior = {
  id: 'baseball-field',
  name: 'Baseball field',
  description:
    'The baseball field, inside the walking track. A bed of low-passed white noise, its level and pan swaying with the ' +
    'bar. Over the whole field at 150 BPM, four rock organ lines in F major come in one at a time over a 22-bar ' +
    'arrangement (two bars of silence first), three of them drifting slowly ahead of and behind the beat; under them ' +
    'a low-passed kick on every beat and closed hats on the eighths, their low-pass sweeping open and shut.',
  samples: () => ({ rock_organ: organNotes() }),
  sound: (_context, output) => {
    const bed = createFieldBed(output);
    const voices = createVoices(output);
    const transport = Tone.getTransport();
    const holdS = TEMPO.beatS * CLIP;

    // Each beat schedules the next one, so the lines that drift early still land ahead of their beat.
    const beats = new Tone.Loop((time) => {
      const step = Math.round(transport.getSecondsAtTime(time) / TEMPO.beatS) + 1;
      const beat = time + TEMPO.beatS;
      for (const note of organStep(step)) voices.organ(note.midi, holdS, beat + note.offsetS);
      voices.kick(beat);
      for (const offset of hatBeat()) voices.hat(hatCutoffHz((step + offset) / 4), beat + offset * TEMPO.beatS);
    }, TEMPO.beatS).start(0);

    return {
      dispose: () => {
        beats.dispose();
        voices.dispose();
        bed.dispose();
      },
    };
  },
};

export default baseballField;
