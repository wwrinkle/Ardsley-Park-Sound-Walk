import * as Tone from 'tone';
import { createFieldBed } from '../../noise/field';
import type { Behavior, BehaviorContext } from '../types';
import { CLIP, hatBeat, hatCutoffHz, keyShift, LINES, organNotes, organStep, TEMPO } from './pattern';
import createVoices from './voices';

export const HOME_PLATE = 'baseball-home-plate';

// How far each line has moved toward its far key, from where they were (or from nothing, to start).
const linesMoved = ({ points }: BehaviorContext, current?: readonly number[]) =>
  LINES.map((line, i) => keyShift(line.farKeys[0], points[HOME_PLATE]?.distance, current?.[i] ?? null));

const baseballField: Behavior = {
  id: 'baseball-field',
  name: 'Baseball field',
  description:
    'The baseball field, inside the walking track. A bed of low-passed white noise, its level and pan swaying with the ' +
    'bar. Over the whole field at 115 BPM, four rock organ lines come in one at a time over a 22-bar arrangement (two ' +
    'bars of silence first), three of them drifting slowly ahead of and behind the beat; under them a low-passed kick ' +
    'on every beat and closed hats on the eighths, their low-pass sweeping open and shut. Within 15 ft of home plate ' +
    'every line is in F major; walking out to 60 m, the lines move a semitone at a time, the second down to E♭ major, ' +
    'the third up to A major, the fourth up to B major, where it starts alternating B and B♭ major every four bars.',
  points: [{ id: HOME_PLATE, name: 'Home plate', kind: 'distance' }],
  samples: () => ({ rock_organ: organNotes() }),
  sound: (context, output) => {
    const bed = createFieldBed(output);
    const voices = createVoices(output);
    const transport = Tone.getTransport();
    const holdS = TEMPO.beatS * CLIP;
    let moved = linesMoved(context);

    // Each beat schedules the next one, so the lines that drift early still land ahead of their beat.
    const beats = new Tone.Loop((time) => {
      const step = Math.round(transport.getSecondsAtTime(time) / TEMPO.beatS) + 1;
      const beat = time + TEMPO.beatS;
      for (const note of organStep(step, moved)) voices.organ(note.midi, holdS, beat + note.offsetS);
      voices.kick(beat);
      for (const offset of hatBeat()) voices.hat(hatCutoffHz((step + offset) / 4), beat + offset * TEMPO.beatS);
    }, TEMPO.beatS).start(0);

    return {
      update: (next) => {
        moved = linesMoved(next, moved);
      },
      dispose: () => {
        beats.dispose();
        voices.dispose();
        bed.dispose();
      },
    };
  },
};

export default baseballField;
