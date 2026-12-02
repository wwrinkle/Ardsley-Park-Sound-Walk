// The walking track's music, by lap. The track center counts the walker's laps; each of the first three laps has its
// own theme, and from the fourth on the third lap's theme keeps playing. Entering the track, a heavily bit-crushed
// voice says "Lap one" (the zone debug's voice), then the first theme starts. Finishing the first or second lap stops
// the theme at the bar, plays the interstitial, then the voice says the new lap's number and its theme starts. Every
// part starts on a bar, so the announcements are in time.
//
// The interstitial, from a Strudel sketch (described here, built from scratch in Tone.js):
//
//   stack(
//     s("~!3 bd!3"),
//     n("0 1 2 4 2 1").scale("Gb4:major").sound("gm_bird_tweet:4, gm_sitar")
//   )
//
// A Strudel cycle is a bar (2 s on the transport). The bird tweet and sitar are FluidR3 GM's (Strudel's
// gm_bird_tweet:4 is another soundfont's), the kick is synthesized (noise/kick.ts).
import { scaleMidi } from '../../music/scale';
import { barSeconds, TRANSPORT_BPM } from '../../music/tempo';

export const BAR_S = barSeconds(TRANSPORT_BPM);

// A note of a lap theme: its start and length in steps of the theme's bar, and the sample pack that plays it.
export type ThemeNote = { step: number; length: number; midi: number; pack: string };

// One bar, repeated for as long as its lap lasts.
export type LapTheme = { name: string; stepsPerBar: number; notes: readonly ThemeNote[] };

// TODO: the three themes. Silent stubs for now.
export const LAP_THEMES: readonly LapTheme[] = [
  { name: 'Lap one', stepsPerBar: 8, notes: [] },
  { name: 'Lap two', stepsPerBar: 8, notes: [] },
  // From the third lap on.
  { name: 'Lap three', stepsPerBar: 8, notes: [] },
];

// The theme for this many completed laps: the first while walking the first lap, the last from then on.
export const themeIndex = (laps: number): number => Math.min(Math.max(0, laps), LAP_THEMES.length - 1);

// The interstitial: a bar of six steps, repeated INTERSTITIAL_BARS times.
export const INTERSTITIAL_BARS = 2;
export const INTERSTITIAL_STEPS = 6;
// "~!3 bd!3": a kick on each of the last three steps.
export const INTERSTITIAL_KICKS: readonly number[] = [3, 4, 5];
// n("0 1 2 4 2 1").scale("Gb4:major"), one note a step, each played by both packs.
export const INTERSTITIAL_SCALE = 'gb4:major';
export const INTERSTITIAL_DEGREES: readonly number[] = [0, 1, 2, 4, 2, 1];
export const INTERSTITIAL_PACKS: readonly string[] = ['bird_tweet', 'sitar'];
export const interstitialNotes = (): readonly number[] =>
  INTERSTITIAL_DEGREES.map((degree) => scaleMidi(INTERSTITIAL_SCALE, degree));

// The spoken lap numbers: a kit of "Lap 1." to "Lap 3.", one per theme.
export const LAP_VOICE = 'lap_voice';
export const lapClip = (lap: number) => `lap_${lap}`;
export const lapClips = () => LAP_THEMES.map((_, i) => lapClip(i + 1));

// What a bar plays.
export type Section = { kind: 'theme'; theme: number } | { kind: 'interstitial' } | { kind: 'announce'; lap: number };

// The track's bars, one after another. `nextBar` is asked once a bar, on the transport; `setLaps` whenever the count
// changes. Starting on the first three laps announces the lap; finishing the first or second plays the interstitial
// and announces the next. Past the third, or with the count going down, the theme just changes at the next bar.
export function createLapSequence(laps: number) {
  let current = laps;
  let queue: Section[] = laps < LAP_THEMES.length ? [{ kind: 'announce', lap: laps + 1 }] : [];
  return {
    setLaps(next: number) {
      if (next === current) return;
      const finished = next > current;
      current = next;
      queue =
        finished && next < LAP_THEMES.length
          ? [
              ...Array.from({ length: INTERSTITIAL_BARS }, (): Section => ({ kind: 'interstitial' })),
              { kind: 'announce', lap: next + 1 },
            ]
          : [];
    },
    nextBar(): Section {
      return queue.shift() ?? { kind: 'theme', theme: themeIndex(current) };
    },
  };
}

// Every note the zone plays, by pack (the behavior's `samples`).
export function lapSamples(): Record<string, (number | string)[]> {
  const samples: Record<string, (number | string)[]> = { [LAP_VOICE]: lapClips() };
  const add = (pack: string, midi: number) => {
    const notes = (samples[pack] ??= []);
    if (!notes.includes(midi)) notes.push(midi);
  };
  for (const pack of INTERSTITIAL_PACKS) for (const midi of interstitialNotes()) add(pack, midi);
  for (const theme of LAP_THEMES) for (const note of theme.notes) add(note.pack, note.midi);
  return samples;
}
