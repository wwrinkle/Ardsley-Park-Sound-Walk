import * as Tone from 'tone';
import { behindCutoffHz, pointDirection } from '../../music/direction';
import { distanceLevel } from '../../music/distanceLevel';
import { createFieldBed } from '../../noise/field';
import type { Behavior, BehaviorContext } from '../types';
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
import createVoices, { type Part, PARTS } from './voices';

// Each part's point, by part. The admin places them, spread over the court: the organ in the center circle, the kick
// and bass at the southwest end, the claps and hats at the northeast end.
export const PART_POINTS: Record<Part, { id: string; name: string }> = {
  organ: { id: 'court-organ', name: 'Organ' },
  bass: { id: 'court-bass', name: 'Bass' },
  kick: { id: 'court-kick', name: 'Kick' },
  claps: { id: 'court-claps', name: 'Claps' },
  hats: { id: 'court-hats', name: 'Hats' },
};

// Where each part comes in, in meters from its point: full within FULL_M, falling by FADE_DB to SILENT_M, silent
// beyond, as on the hockey rink. The court is about 32 by 21 m; the four outer points sit a quarter of the way in
// from each end and side, 16 m apart along the court, 10.5 m across and 9.6 m from the center circle. So from most of
// the court three or four parts are heard and from the center all five; on a point, its neighbor across the court
// and the organ come through about 8 to 9 dB down, its neighbor along the court about 16 dB, and the far corner's
// hardly at all. A single GPS fix moves the mix a little, never all of it at once.
export const FULL_M = 3;
export const SILENT_M = 18;
export const FADE_DB = -18;

export const partLevel = (distanceM: number | null | undefined) => distanceLevel(distanceM, FULL_M, SILENT_M, FADE_DB);

// How quickly the parts follow the walker, in seconds: the fixes come about once a second.
const FOLLOW_S = 0.5;

const basketballCourt: Behavior = {
  id: 'basketball-court',
  name: 'Basketball court',
  description:
    "The basketball court. The fields' bed of low-passed white noise throughout. Over it, five parts, each at its " +
    'own point spread over the court: a rock organ line in B dorian in the center circle, a kick and a synth bass ' +
    '(ducked by the kick) at the southwest end, claps and hi-hats at the northeast end. Each is full within 3 m of ' +
    'its point and fades out by 18 m, so they bleed into each other and all five are heard from the center, each ' +
    'panned to where its point is around you (from the way you are walking), muffled when it is behind you.',
  points: PARTS.map((part) => ({ ...PART_POINTS[part], kind: 'distance' as const })),
  samples: () => ({ rock_organ: organNotes(), synth_bass_1: bassNotes() }),
  sound: (context, output) => {
    const bed = createFieldBed(output);
    const voices = createVoices(output);
    // The parts' levels as last set, so a silent one isn't played.
    const audible = {} as Record<Part, boolean>;
    const follow = ({ points, walk }: BehaviorContext, rampS: number) => {
      for (const part of PARTS) {
        const point = points[PART_POINTS[part].id];
        const level = partLevel(point?.distance);
        const { pan, behind } = pointDirection(point?.bearing, point?.distance, walk.headingDeg);
        const channel = voices.channels[part];
        channel.level.gain.rampTo(level, rampS);
        channel.panner.pan.rampTo(pan, rampS);
        channel.filter.frequency.rampTo(behindCutoffHz(behind), rampS);
        audible[part] = level > 0;
      }
    };
    follow(context, 0);

    const transport = Tone.getTransport();
    // Each bar is worked out as it starts (its random choices too) and scheduled into it.
    const bars = new Tone.Loop((time) => {
      const bar = Math.round(transport.getSecondsAtTime(time) / BAR_S);
      const at = (bars: number) => time + bars * BAR_S;
      if (audible.organ)
        for (const note of organBar())
          voices.organ(note.midi, note.length * BAR_S * ORGAN_CLIP, at(note.at), ORGAN_SCOOP);
      if (audible.bass)
        for (const note of bassBar(bar))
          voices.bass(note.midi, note.length * BAR_S, at(note.at), { semitones: note.scoop, attackS: BASS_SCOOP_S });
      if (audible.hats) for (const hit of hatBar(bar)) voices.hat(hit.kind, hit.velocity, at(hit.at));
      for (const offset of kickBar(bar)) {
        if (audible.kick) voices.kick(at(offset));
        voices.duck(at(offset));
      }
      if (audible.claps) for (const [offset, length] of CLAPS) voices.clap(length * BAR_S * CLAP_CLIP, at(offset));
    }, BAR_S).start(0);

    return {
      update: (next) => follow(next, FOLLOW_S),
      dispose: () => {
        bars.dispose();
        voices.dispose();
        bed.dispose();
      },
    };
  },
};

export default basketballCourt;
