import * as Tone from 'tone';
import { createFieldBed } from '../../noise/field';
import type { Behavior, BehaviorContext } from '../types';
import {
  hatBeatLeft,
  hatBeatRight,
  hatCutoffHz,
  keyShift,
  LEFT_SWEEP_BARS,
  LINES,
  organNotes,
  organStep,
  RIGHT_SWEEP_BARS,
  TEMPO,
} from './pattern';
import createVoices from './voices';

export const HOME_PLATE = 'softball-home-plate';

// How far each line has moved from its home key toward A♭, from where they were (or from nothing, to start).
const linesMoved = ({ points }: BehaviorContext, current?: readonly number[]) =>
  LINES.map((line, i) => keyShift(line, points[HOME_PLATE]?.distance, current?.[i] ?? null));

const softballField: Behavior = {
  id: 'softball-field',
  name: 'Softball field',
  description:
    'The softball field, inside the walking track. A bed of low-passed white noise, its level and pan swaying with the ' +
    "bar. Over the whole field at the baseball field's 115 BPM and in its 22-bar arrangement, four rock organ lines " +
    'come in one at a time; under them a low-passed kick on every beat and two closed hats, hard left and hard right, ' +
    'their low-passes sweeping open and shut at different rates: the left on the eighths, the right only on the ' +
    'off-beats, from a rest to four hats across the eighth. Within 15 ft of home plate the lines are in different ' +
    'keys: A♭, C, A♭ an octave up, and B♭ major; walking out to 69 m, they move a semitone at a time until all four are ' +
    'in A♭ major.',
  points: [{ id: HOME_PLATE, name: 'Home plate', kind: 'distance' }],
  samples: () => ({ rock_organ: organNotes() }),
  sound: (context, output) => {
    const bed = createFieldBed(output);
    const voices = createVoices(output);
    const transport = Tone.getTransport();
    let moved = linesMoved(context);

    const beats = new Tone.Loop((time) => {
      const step = Math.round(transport.getSecondsAtTime(time) / TEMPO.beatS);
      for (const note of organStep(step, moved))
        voices.organ(note.midi, note.length * note.clip * TEMPO.beatS, time + note.at * TEMPO.beatS);
      voices.kick(time);
      for (const offset of hatBeatLeft())
        voices.hat('left', hatCutoffHz((step + offset) / 4, LEFT_SWEEP_BARS), time + offset * TEMPO.beatS);
      for (const offset of hatBeatRight())
        voices.hat('right', hatCutoffHz((step + offset) / 4, RIGHT_SWEEP_BARS), time + offset * TEMPO.beatS);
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

export default softballField;
