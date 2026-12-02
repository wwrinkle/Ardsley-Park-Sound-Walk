import * as Tone from 'tone';
import type { Behavior, BehaviorContext } from '../types';
import type { Part } from './parts';
import { createLapSequence, interstitial, LAP_THEMES, LAP_VOICE, lapClips, TEMPO, themePart } from './pattern';
import createVoices, { PACKS } from './voices';

export const TRACK_CENTER = 'track-center';

const lapsOf = ({ points }: BehaviorContext) => points[TRACK_CENTER]?.laps?.laps ?? 0;

// Every note the zone can play, by pack: each part's bars, with the random rolls swept so every choice comes up.
const SAMPLE_BARS = 128;
const SAMPLE_ROLLS = Array.from({ length: 10 }, (_, i) => (i + 0.5) / 10);
export function trackSamples(): Record<string, (number | string)[]> {
  const notes: Record<string, Set<number>> = {};
  const parts: Part[] = [interstitial, ...LAP_THEMES.flatMap((theme) => theme.parts.map(([, part]) => part))];
  for (const part of new Set(parts))
    for (let bar = 0; bar < SAMPLE_BARS; bar++)
      for (const roll of SAMPLE_ROLLS)
        for (const event of part(bar, () => roll)) {
          const pack = PACKS[event.voice];
          if (pack && event.midi !== undefined) (notes[pack] ??= new Set()).add(event.midi);
        }
  return {
    [LAP_VOICE]: lapClips(),
    ...Object.fromEntries(Object.entries(notes).map(([pack, set]) => [pack, [...set].sort((a, b) => a - b)])),
  };
}

const walkingTrack: Behavior = {
  id: 'walking-track',
  name: 'Walking track',
  description:
    'The walking path round the baseball, softball and soccer fields: a ring following the path, with the fields cut ' +
    'out as a hole. The track center counts laps, and each of the first three has its own theme at 130 BPM, in G♭ ' +
    'major: hats building to drums and piano; then piano, triangle bass and a pan flute; then a busier groove with ' +
    "claps, a piano arpeggio and supersaw lines. From the fourth lap on, the third lap's theme keeps playing. " +
    'Entering, a bit-crushed voice says "Lap one" on the theme\'s first downbeat. Finishing the first or second lap ' +
    'stops the theme for a two-bar interstitial (a kick, and bird tweet and sitar), then the next theme starts with ' +
    'the voice saying the new lap. Everything starts on the bar.',
  points: [{ id: TRACK_CENTER, name: 'Track center', kind: 'lap' }],
  samples: trackSamples,
  sound: (context, output) => {
    const voices = createVoices(output);
    const sequence = createLapSequence(lapsOf(context));
    const random = Math.random;

    const bars = new Tone.Loop((time) => {
      const section = sequence.nextBar();
      if (section.kind === 'theme' && section.announce !== undefined) voices.announce(section.announce, time);
      const { part, bar } =
        section.kind === 'interstitial'
          ? { part: interstitial, bar: section.bar }
          : themePart(LAP_THEMES[section.theme], section.bar);
      for (const event of part(bar, random)) voices.play(event, TEMPO.barS, time);
    }, TEMPO.barS).start(0);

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
