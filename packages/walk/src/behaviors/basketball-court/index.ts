import * as Tone from 'tone';
import { distanceLevel } from '../../music/distanceLevel';
import { createFieldBed } from '../../noise/field';
import type { Behavior } from '../types';
import {
  BAR_S,
  BASS_SCOOP_S,
  bassBar,
  bassNotes,
  CLAP_CLIP,
  CLAPS,
  hatBar,
  kickBar,
  ORGAN_CLIP,
  ORGAN_SCOOP,
  organBar,
  organNotes,
} from './pattern';
import createVoices, { type Layer } from './voices';

export const CENTER_CIRCLE = 'center-circle';

// Where each layer comes in, in meters from the center circle: silent from `silentM`, full within `fullM`. The court
// is about 32 by 21 m, so its corners are 19 m out and the middles of its long sides 10.5 m. The hats come in first,
// near the edge, then the kick and claps, then the bass, and the organ last, full only inside the circle (1.8 m).
export const LAYERS: Record<Layer, { fullM: number; silentM: number }> = {
  hats: { fullM: 15, silentM: 20 },
  drums: { fullM: 12, silentM: 17 },
  bass: { fullM: 8, silentM: 13 },
  organ: { fullM: 2, silentM: 7 },
};

export const layerLevel = (layer: Layer, distanceM: number | null | undefined) =>
  distanceLevel(distanceM, LAYERS[layer].fullM, LAYERS[layer].silentM);

// How quickly the layers follow the distance, in seconds: the fixes come about once a second.
const LEVEL_RAMP_S = 0.5;

const basketballCourt: Behavior = {
  id: 'basketball-court',
  name: 'Basketball court',
  description:
    "The basketball court. The fields' bed of low-passed white noise throughout. Over it, from the edge in toward " +
    'the center circle: hi-hats, then kick and claps, then a synth bass ducked by the kick, and last, within 7 m of ' +
    'the center circle and full inside it, a rock organ line in B dorian.',
  points: [{ id: CENTER_CIRCLE, name: 'Center circle', kind: 'distance' }],
  samples: () => ({ rock_organ: organNotes(), synth_bass_1: bassNotes() }),
  sound: (context, output) => {
    const bed = createFieldBed(output);
    const voices = createVoices(output);
    const setLevels = (distanceM: number | null | undefined, rampS: number) => {
      for (const layer of Object.keys(LAYERS) as Layer[])
        voices.layers[layer].gain.rampTo(layerLevel(layer, distanceM), rampS);
    };
    setLevels(context.points[CENTER_CIRCLE]?.distance, 0);

    const transport = Tone.getTransport();
    // Each bar is worked out as it starts (its random choices too) and scheduled into it.
    const bars = new Tone.Loop((time) => {
      const bar = Math.round(transport.getSecondsAtTime(time) / BAR_S);
      const at = (bars: number) => time + bars * BAR_S;
      for (const note of organBar())
        voices.organ(note.midi, note.length * BAR_S * ORGAN_CLIP, at(note.at), ORGAN_SCOOP);
      for (const note of bassBar(bar))
        voices.bass(note.midi, note.length * BAR_S, at(note.at), { semitones: note.scoop, attackS: BASS_SCOOP_S });
      for (const hit of hatBar(bar)) voices.hat(hit.kind, hit.velocity, at(hit.at));
      for (const offset of kickBar(bar)) voices.kick(at(offset));
      for (const [offset, length] of CLAPS) voices.clap(length * BAR_S * CLAP_CLIP, at(offset));
    }, BAR_S).start(0);

    return {
      update: ({ points }) => setLevels(points[CENTER_CIRCLE]?.distance, LEVEL_RAMP_S),
      dispose: () => {
        bars.dispose();
        voices.dispose();
        bed.dispose();
      },
    };
  },
};

export default basketballCourt;
