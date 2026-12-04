// The walking track's music, by lap, from the Strudel sketch in ideas.txt (its parts are in parts.ts). The track
// center counts the walker's laps; each of the first three laps has its own theme, and from the fourth on the third
// lap's theme keeps playing. Entering the track, the first theme starts and a bit-crushed voice (the zone debug's)
// says "Lap one" on its first downbeat. Finishing the first or second lap stops the theme at the bar and plays the
// interstitial; the next theme starts with the voice saying the new lap's number over its first downbeat. Every part
// starts on a bar, so the announcements are in time, with no gap before the theme.
//
// The sketch's tempo is 130 BPM (setcpm(130 / 4), a cycle a bar), against the transport's 120: the track lays its
// bars out at its own tempo from 0 on the transport.
import { tempo } from '../../music/tempo';
import { drums1, hats1, interstitial, noise1, piano1, piano2, section1, section2, stack, type Part } from './parts';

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

export const INTERSTITIAL_BARS = 2;
export { interstitial };

// The spoken lap numbers: a kit of "Lap 1." to "Lap 3.", one per theme.
export const LAP_VOICE = 'lap_voice';
export const lapClip = (lap: number) => `lap_${lap}`;
export const lapClips = () => LAP_THEMES.map((_, i) => lapClip(i + 1));

// What a bar plays: a theme's bar (counted from when it started), with the lap to announce on its downbeat if any,
// or the interstitial.
export type Section =
  { kind: 'theme'; theme: number; bar: number; announce?: number } | { kind: 'interstitial'; bar: number };

// What the track has played of each lap's start, kept for the whole walk (index.ts holds one), not per zone sound:
// the zone's sound is made afresh every time the walker comes back onto the track, and a lap's interstitial and
// announcement play once, however often the walker leaves the track and comes back during it. `heard` is the highest
// lap whose start has played (0 for none).
export type TrackMemory = { heard: number };
export const createTrackMemory = (): TrackMemory => ({ heard: 0 });

// The track's bars, one after another. `nextBar` is asked once a bar, on the transport; `setLaps` whenever the count
// changes. Each of the first three laps starts once: the first entry announces it (no interstitial), and finishing
// the first or second lap on the track plays the interstitial and announces the next. Coming back onto the track
// during a lap already started plays its theme straight away, without either. Past the third, the third theme
// carries on. A count going down (only an override does that) changes the theme at the next bar, and forgets the
// laps past it, so they start again when the count comes back up.
export function createLapSequence(laps: number, memory: TrackMemory = createTrackMemory()) {
  let current = laps;
  let queue: Section[] = [];
  let announce: number | null = null;
  let theme = themeIndex(laps);
  let themeBar = 0;
  // Whether the start of lap `lap` (1 for the first) is still to play.
  const owed = (lap: number) => lap <= LAP_THEMES.length && lap > memory.heard;
  if (owed(laps + 1)) {
    announce = laps + 1;
    memory.heard = laps + 1;
  }
  return {
    setLaps(next: number) {
      if (next === current) return;
      const finished = next > current;
      current = next;
      if (!finished) memory.heard = Math.min(memory.heard, next + 1);
      if (finished && owed(next + 1)) {
        queue = Array.from({ length: INTERSTITIAL_BARS }, (_, bar): Section => ({ kind: 'interstitial', bar }));
        announce = next + 1;
        memory.heard = next + 1;
      } else if (themeIndex(next) !== theme) {
        queue = [];
        announce = null;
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
      const section: Section = { kind: 'theme', theme, bar: themeBar++ };
      if (announce !== null) {
        section.announce = announce;
        announce = null;
      }
      return section;
    },
  };
}
