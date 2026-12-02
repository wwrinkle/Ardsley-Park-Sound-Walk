import * as Tone from 'tone';
import { createRoom } from '../../music/room';
import { createVoices, playPitchedSample, playSample, type Scoop } from '../../music/voices';
import { clapBuffer } from '../../noise/clap';
import { type HatKind, hatBuffer } from '../../noise/hats';
import { kickBuffer } from '../../noise/kick';
import type { ZoneOutput } from '../types';
import { DUCK } from './pattern';

const ORGAN_LEVEL = 0.5;
const BASS_LEVEL = 0.6;
const HAT_LEVEL = 0.5;
const KICK_LEVEL = 0.6;
// The sketch's postgain(.3).
const CLAP_LEVEL = 0.3;
// How much goes into the rooms: the organ and hats share one (room .5), the claps have a bigger one (room .6,
// roomsize 7). Decays in seconds.
const ROOM_SEND = 0.5;
const ROOM_DECAY_S = 2;
const CLAP_SEND = 0.6;
const CLAP_ROOM_DECAY_S = 7;

// The lines that fade in, each with its own gain, as the walker nears the center circle (index.ts sets them).
export type Layer = 'hats' | 'drums' | 'bass' | 'organ';

// The zone's instruments: the rock organ and synth bass (the FluidR3 GM soundfont's), and synthesized hats, kick and
// clap. Each layer plays through its gain, ahead of the rooms, so a fading layer's reverb fades with it.
export default function createBasketballVoices(output: ZoneOutput) {
  const voices = createVoices();
  const room = createRoom(ROOM_DECAY_S).connect(output);
  const clapRoom = createRoom(CLAP_ROOM_DECAY_S).connect(output);
  const nodes: { dispose(): unknown }[] = [room, clapRoom];
  const gain = (level: number) => {
    const node = new Tone.Gain(level);
    nodes.push(node);
    return node;
  };

  const layers: Record<Layer, Tone.Gain> = { hats: gain(0), drums: gain(0), bass: gain(0), organ: gain(0) };
  for (const layer of Object.values(layers)) layer.connect(output);
  layers.organ.chain(gain(ROOM_SEND), room);
  layers.hats.chain(gain(ROOM_SEND), room);

  const organLevel = gain(ORGAN_LEVEL).connect(layers.organ);
  // The bass ducks under each kick.
  const duck = gain(1).connect(layers.bass);
  const bassLevel = gain(BASS_LEVEL).connect(duck);
  const hatLevel = gain(HAT_LEVEL).connect(layers.hats);
  const kickLevel = gain(KICK_LEVEL).connect(layers.drums);
  const clapLevel = gain(CLAP_LEVEL).connect(layers.drums);
  clapLevel.chain(gain(CLAP_SEND), clapRoom);

  const hats: Record<HatKind, Tone.ToneAudioBuffer> = { closed: hatBuffer('closed'), open: hatBuffer('open') };
  const kick = kickBuffer();
  const clap = clapBuffer();
  nodes.push(hats.closed, hats.open, kick, clap);

  return {
    layers,
    organ(midi: number, holdS: number, time: number, scoop: Scoop) {
      playPitchedSample(voices, 'rock_organ', midi, organLevel, time, holdS, scoop);
    },
    bass(midi: number, holdS: number, time: number, scoop: Scoop) {
      playPitchedSample(voices, 'synth_bass_1', midi, bassLevel, time, holdS, scoop);
    },
    hat(kind: HatKind, velocity: number, time: number) {
      const level = new Tone.Gain(velocity).connect(hatLevel);
      voices.add([level], time + hats[kind].duration + 0.01);
      playSample(voices, hats[kind], 1, level, time, null);
    },
    kick(time: number) {
      playSample(voices, kick, 1, kickLevel, time, null);
      // Down in 5 ms (so it doesn't click), and back up over the duck's attack.
      duck.gain.setValueAtTime(1, time);
      duck.gain.linearRampToValueAtTime(1 - DUCK.depth, time + 0.005);
      duck.gain.linearRampToValueAtTime(1, time + DUCK.attackS);
    },
    clap(holdS: number, time: number) {
      playSample(voices, clap, 1, clapLevel, time, holdS);
    },
    dispose() {
      voices.dispose();
      for (const node of nodes) node.dispose();
    },
  };
}
