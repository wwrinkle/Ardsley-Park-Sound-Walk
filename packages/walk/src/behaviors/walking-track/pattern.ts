// The walking track's music, by lap, from the Strudel sketch in ideas.txt (its parts are in parts.ts). The track
// center counts the walker's laps; each of the first three laps has its own theme, and from the fourth on the third
// lap's theme keeps playing. Entering the track, a heavily bit-crushed voice says "Lap one" (the zone debug's voice),
// then the first theme starts. Finishing the first or second lap stops the theme at the bar, plays the interstitial,
// then the voice says the new lap's number and its theme starts. Every part starts on a bar, so the announcements are
// in time.
//
// The sketch's tempo is 130 BPM (setcpm(130 / 4), a cycle a bar), against the transport's 120: the track lays its
// bars out at its own tempo from 0 on the transport.
import { tempo } from '../../music/tempo';
import {
  drums1,
  hats1,
  interstitial,
  noise1,
  piano1,
  piano2,
  section1,
  section2,
  stack,
  type Part,
} from './parts';

export const TEMPO = tempo(130);

// A theme: its parts in turn, each for so many bars, then its last part for as long as the lap lasts. The sketch's
// arrange(), lap by lap.
export type LapTheme = { name: string; parts: readonly (readonly [bars: number, part: Part])[] };

export const LAP_THEMES: readonly LapTheme[] = [
  {
    name: 'Lap one',
    parts: [
      [2, hats1],
      [2, stack(noise1(), hats1)],
      [4, drums1],
      [4, stack(drums1, piano1)],
      [4, stack(drums1, piano1, piano2)],
    ],
  },
  { name: 'Lap two', parts: [[8, section1]] },
  // From the third lap on.
  {
    name: 'Lap three',
    parts: [
      [8, section2],
      [2, hats1],
      [16, section2],
    ],
  },
];

// The part a theme plays in its `bar` (from 0 as it starts), and the bar of that part.
export function themePart(theme: LapTheme, bar: number): { part: Part; bar: number } {
  let start = 0;
  for (const [bars, part] of theme.parts) {
    if (bar < start + bars) return { part, bar: bar - start };
    start += bars;
  }
  const [lastBars, last] = theme.parts[theme.parts.length - 1];
  return { part: last, bar: bar - start + lastBars };
}

// The theme for this many completed laps: the first while walking the first lap, the last from then on.
export const themeIndex = (laps: number): number => Math.min(Math.max(0, laps), LAP_THEMES.length - 1);

export const INTERSTITIAL_BARS = 4;
export { interstitial };

// The spoken lap numbers: a kit of "Lap 1." to "Lap 3.", one per theme.
export const LAP_VOICE = 'lap_voice';
export const lapClip = (lap: number) => `lap_${lap}`;
export const lapClips = () => LAP_THEMES.map((_, i) => lapClip(i + 1));

// What a bar plays: a theme's bar (counted from when it started), the interstitial, or a lap's announcement.
export type Section =
  | { kind: 'theme'; theme: number; bar: number }
  | { kind: 'interstitial'; bar: number }
  | { kind: 'announce'; lap: number };

// The track's bars, one after another. `nextBar` is asked once a bar, on the transport; `setLaps` whenever the count
// changes. Starting on the first three laps announces the lap; finishing the first or second plays the interstitial
// and announces the next. Past the third, the third theme carries on; with the count going down, the theme changes
// at the next bar.
export function createLapSequence(laps: number) {
  let current = laps;
  let queue: Section[] = laps < LAP_THEMES.length ? [{ kind: 'announce', lap: laps + 1 }] : [];
  let theme = themeIndex(laps);
  let themeBar = 0;
  return {
    setLaps(next: number) {
      if (next === current) return;
      const finished = next > current;
      current = next;
      if (finished && next < LAP_THEMES.length) {
        queue = [
          ...Array.from({ length: INTERSTITIAL_BARS }, (_, bar): Section => ({ kind: 'interstitial', bar })),
          { kind: 'announce', lap: next + 1 },
        ];
      } else if (themeIndex(next) !== theme) {
        queue = [];
      }
    },
    nextBar(): Section {
      const queued = queue.shift();
      if (queued) return queued;
      const next = themeIndex(current);
      if (next !== theme) {
        theme = next;
        themeBar = 0;
      }
      return { kind: 'theme', theme, bar: themeBar++ };
    },
  };
}
