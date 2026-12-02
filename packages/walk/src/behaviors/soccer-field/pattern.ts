// The goals' music, from a Strudel sketch (described here, built from scratch in Tone.js). A Strudel cycle is the
// transport's bar (2 s).
//
//   const noiseSettings = pattern => pattern
//     .lpf(500).lpenv(.5).lpattack(0.25).lpdecay(0.9).lpsustain(2).gain(0.6).dist(.7)
//   $: noiseSettings(s("white?*2"))
//   $: noiseSettings(s("white?0.4*6"))
//   $: noiseSettings(s("white?0.9*12"))
//   $: noiseSettings(s("white?0.7*8"))
//   $: note("A2").sound("gm_rock_organ, gm_electric_bass_pick:3").vib(.05).struct("x*16").clip(.95).room(.1).lpf(300)
//
// Four lines of white noise bursts, each line an even grid of bursts that each may be left out, so together they
// stutter at random. Each burst is low-passed at 500 Hz, opening half an octave (to 707 Hz) over a quarter second
// and holding there (Strudel caps the sustain at 1, so lpsustain(2) holds it open and lpdecay does nothing). Under
// them, A2 on rock organ and picked bass in sixteenths, low-passed at 300 Hz. The sketch's vib(.05) is left out: each
// sixteenth starts its own 0.05 Hz wobble, which moves it by about a fiftieth of a semitone before it ends.
import { noteMidi } from '../../music/scale';
import { barSeconds, TRANSPORT_BPM } from '../../music/tempo';

export const BAR_S = barSeconds(TRANSPORT_BPM);

// A noise line: so many bursts a bar, each played with this chance (the sketch's `?` leaves one out half the time,
// `?0.4` 40% of the time, and so on).
export type NoiseLine = { perBar: number; chance: number };
export const NOISE_LINES: readonly NoiseLine[] = [
  { perBar: 2, chance: 0.5 },
  { perBar: 6, chance: 0.6 },
  { perBar: 12, chance: 0.1 },
  { perBar: 8, chance: 0.3 },
];

// Each burst's low-pass: from REST_HZ, opening by ENV_OCTAVES over ATTACK_S, then held.
export const NOISE_FILTER = { restHz: 500, envOctaves: 0.5, attackS: 0.25 };
export const NOISE_GAIN = 0.6;
export const NOISE_DRIVE = 0.7;

// Which of a line's bursts play this bar: their starts, in bars.
export function noiseBursts(line: NoiseLine, random: () => number = Math.random): number[] {
  return Array.from({ length: line.perBar }, (_, i) => i / line.perBar).filter(() => random() < line.chance);
}

// The drone: sixteen to a bar, each held 0.95 of its length. The sketch's A2 at one goal, and a half step higher, B♭2,
// at the other (index.ts).
export const DRONE_LOW = noteMidi('A2');
export const DRONE_HIGH = noteMidi('Bb2');
export const DRONE_PER_BAR = 16;
export const DRONE_CLIP = 0.95;
export const DRONE_PACKS = ['rock_organ', 'electric_bass_pick'] as const;

// How loud the goals' music is from a goal: full within 15 ft, fading in from 30 ft.
export const FULL_M = 4.572;
export const SILENT_M = 9.144;
export const FADE_DB = -30;
