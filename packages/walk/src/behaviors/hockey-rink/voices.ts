import * as Tone from 'tone';
import { behindCutoffHz } from '../../music/direction';
import { createRoom } from '../../music/room';
import { createVoices, playPitchedSample, playSample } from '../../music/voices';
import { kickBuffer } from '../../noise/kick';
import { perSampleRate } from '../../music/perSampleRate';
import type { ZoneOutput } from '../types';
import { DUCK, THEMES } from './pattern';

// The organ themes' level, before each theme's own (the low E's is twice this).
const ORGAN_LEVEL = 0.4;
// Their room (the sketch's room .5): what goes in, and its decay in seconds.
const ORGAN_SEND = 0.5;
const ORGAN_ROOM_DECAY_S = 2;
// The kick, low-passed at 200 Hz into a big room (room .6, roomsize 9), lowered to sit under the organs.
const KICK_LEVEL = 0.5;
const KICK_CUTOFF_HZ = 200;
const KICK_SEND = 0.6;
const KICK_ROOM_DECAY_S = 9;
// The noise: driven, then down to postgain .2 (the sketch's .3, lowered to sit under the organs), low-passed at 1.7 kHz.
const NOISE_DRIVE = 0.5;
const NOISE_POSTGAIN = 0.2;
const NOISE_CUTOFF_HZ = 1700;

const noiseSamples = perSampleRate((sampleRate) =>
  Float32Array.from({ length: sampleRate }, () => Math.random() * 2 - 1),
);

// One theme's way out: its distance level, then where it is around the walker (pan, and muffled from behind).
export type ThemeChannel = { level: Tone.Gain; filter: Tone.Filter; panner: Tone.Panner };

// The rink's instruments: the rock organ (the FluidR3 GM soundfont's) for the themes, a synthesized kick, and white
// noise. Every theme goes through the duck, room and all, so the kick pumps the whole organ sound.
export default function createHockeyVoices(output: ZoneOutput) {
  const voices = createVoices();
  const nodes: { dispose(): unknown }[] = [];
  const own = <T extends { dispose(): unknown }>(node: T): T => {
    nodes.push(node);
    return node;
  };

  const duck = own(new Tone.Gain(1)).connect(output);
  const organRoom = own(createRoom(ORGAN_ROOM_DECAY_S)).connect(duck);
  const channels: Record<string, ThemeChannel> = {};
  const themeLevels: Record<string, Tone.Gain> = {};
  for (const theme of THEMES) {
    const level = own(new Tone.Gain(0));
    const filter = own(new Tone.Filter({ type: 'lowpass', frequency: behindCutoffHz(0), rolloff: -12 }));
    const panner = own(new Tone.Panner(0));
    level.chain(filter, panner, duck);
    panner.chain(own(new Tone.Gain(ORGAN_SEND)), organRoom);
    channels[theme.id] = { level, filter, panner };
    themeLevels[theme.id] = own(new Tone.Gain(ORGAN_LEVEL * theme.level)).connect(level);
  }

  const kickRoom = own(createRoom(KICK_ROOM_DECAY_S)).connect(output);
  const kickLevel = own(new Tone.Gain(KICK_LEVEL));
  kickLevel.chain(own(new Tone.Filter({ type: 'lowpass', frequency: KICK_CUTOFF_HZ, rolloff: -12 })), output);
  kickLevel.chain(own(new Tone.Gain(KICK_SEND)), kickRoom);
  const kick = own(kickBuffer());

  const noiseIn = own(new Tone.Gain(1));
  noiseIn.chain(
    own(new Tone.Distortion(NOISE_DRIVE)),
    own(new Tone.Gain(NOISE_POSTGAIN)),
    own(new Tone.Filter({ type: 'lowpass', frequency: NOISE_CUTOFF_HZ, rolloff: -12 })),
    output,
  );
  const noise = own(new Tone.ToneAudioBuffer().fromArray(noiseSamples(Tone.getContext().sampleRate)));

  return {
    channels,
    organ(themeId: string, midi: number, holdS: number, time: number) {
      playPitchedSample(voices, 'rock_organ', midi, themeLevels[themeId], time, holdS);
    },
    kick(time: number) {
      playSample(voices, kick, 1, kickLevel, time, null);
      duck.gain.setValueAtTime(1, time);
      duck.gain.linearRampToValueAtTime(DUCK.level, time + DUCK.downS);
      duck.gain.linearRampToValueAtTime(1, time + DUCK.downS + DUCK.upS);
    },
    noise(gain: number, holdS: number, time: number) {
      const level = new Tone.Gain(gain).connect(noiseIn);
      voices.add([level], time + holdS + 0.02);
      playSample(voices, noise, 1, level, time, holdS);
    },
    dispose() {
      voices.dispose();
      for (const node of nodes) node.dispose();
    },
  };
}
