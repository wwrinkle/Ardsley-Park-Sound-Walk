import * as Tone from 'tone';
import { behindCutoffHz } from '../../music/direction';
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

// The court's parts, each played from its own point (index.ts).
export const PARTS = ['organ', 'bass', 'kick', 'claps', 'hats'] as const;
export type Part = (typeof PARTS)[number];

// One part's way out: its distance level, then where its point is around the walker (muffled from behind, and
// panned). Its room send is taken after these, so a fading part's reverb fades with it and comes from the same side.
export type PartChannel = { level: Tone.Gain; filter: Tone.Filter; panner: Tone.Panner };

// The zone's instruments: the rock organ and synth bass (the FluidR3 GM soundfont's), and synthesized hats, kick and
// clap, each part on its own channel.
export default function createBasketballVoices(output: ZoneOutput) {
  const voices = createVoices();
  const nodes: { dispose(): unknown }[] = [];
  const own = <T extends { dispose(): unknown }>(node: T): T => {
    nodes.push(node);
    return node;
  };
  const room = own(createRoom(ROOM_DECAY_S)).connect(output);
  const clapRoom = own(createRoom(CLAP_ROOM_DECAY_S)).connect(output);
  const sends: Partial<Record<Part, [number, Tone.ToneAudioNode]>> = {
    organ: [ROOM_SEND, room],
    hats: [ROOM_SEND, room],
    claps: [CLAP_SEND, clapRoom],
  };

  const channels = {} as Record<Part, PartChannel>;
  for (const part of PARTS) {
    const level = own(new Tone.Gain(0));
    const filter = own(new Tone.Filter({ type: 'lowpass', frequency: behindCutoffHz(0), rolloff: -12 }));
    const panner = own(new Tone.Panner(0));
    level.chain(filter, panner, output);
    const send = sends[part];
    if (send) panner.chain(own(new Tone.Gain(send[0])), send[1]);
    channels[part] = { level, filter, panner };
  }

  const organLevel = own(new Tone.Gain(ORGAN_LEVEL)).connect(channels.organ.level);
  // The bass ducks under each kick.
  const duck = own(new Tone.Gain(1)).connect(channels.bass.level);
  const bassLevel = own(new Tone.Gain(BASS_LEVEL)).connect(duck);
  const hatLevel = own(new Tone.Gain(HAT_LEVEL)).connect(channels.hats.level);
  const kickLevel = own(new Tone.Gain(KICK_LEVEL)).connect(channels.kick.level);
  const clapLevel = own(new Tone.Gain(CLAP_LEVEL)).connect(channels.claps.level);

  const hats: Record<HatKind, Tone.ToneAudioBuffer> = {
    closed: own(hatBuffer('closed')),
    open: own(hatBuffer('open')),
  };
  const kick = own(kickBuffer());
  const clap = own(clapBuffer());

  return {
    channels,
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
    },
    // The bass's duck, on every kick, heard or not: down in 5 ms (so it doesn't click), and back up over the duck's
    // attack.
    duck(time: number) {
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
