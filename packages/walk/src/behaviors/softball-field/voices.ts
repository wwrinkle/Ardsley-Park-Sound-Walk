import * as Tone from 'tone';
import { createRoom } from '../../music/room';
import { createVoices, playPitchedSample, playSample } from '../../music/voices';
import { hatBuffer } from '../../noise/hats';
import { kickBuffer } from '../../noise/kick';
import type { ZoneOutput } from '../types';

// TODO: levels to set by ear. The organ, kick and hats at the baseball field's levels (the same sketch gains).
const ORGAN_LEVEL = 0.5;
const KICK_LEVEL = 0.5;
const KICK_CUTOFF_HZ = 700;
// Each hat; both share a room (room .6).
const HAT_LEVEL = 0.6;
const HAT_SEND = 0.6;
const HAT_ROOM_DECAY_S = 2;

export type HatSide = 'left' | 'right';

// The softball field's instruments: the rock organ (the FluidR3 GM soundfont's), a synthesized kick and two
// synthesized closed hats, hard left and hard right, each through a low-pass of its own.
export default function createSoftballVoices(output: ZoneOutput) {
  const voices = createVoices();
  const nodes: { dispose(): unknown }[] = [];
  const own = <T extends { dispose(): unknown }>(node: T): T => {
    nodes.push(node);
    return node;
  };

  const organLevel = own(new Tone.Gain(ORGAN_LEVEL)).connect(output);

  const kick = own(kickBuffer());
  const kickLevel = own(new Tone.Gain(KICK_LEVEL));
  kickLevel.chain(own(new Tone.Filter({ type: 'lowpass', frequency: KICK_CUTOFF_HZ, Q: 1, rolloff: -12 })), output);

  const hat = own(hatBuffer('closed'));
  const room = own(createRoom(HAT_ROOM_DECAY_S)).connect(output);
  const roomSend = own(new Tone.Gain(HAT_SEND)).connect(room);
  const hatChannel = (pan: number) => {
    const level = own(new Tone.Gain(HAT_LEVEL));
    const filter = own(new Tone.Filter({ type: 'lowpass', frequency: 1000, Q: 1, rolloff: -12 }));
    const panner = own(new Tone.Panner(pan));
    level.chain(filter, panner, output);
    panner.connect(roomSend);
    return { level, filter };
  };
  const hats: Record<HatSide, ReturnType<typeof hatChannel>> = { left: hatChannel(-1), right: hatChannel(1) };

  return {
    organ(midi: number, holdS: number, time: number) {
      playPitchedSample(voices, 'rock_organ', midi, organLevel, time, holdS);
    },
    kick(time: number) {
      playSample(voices, kick, 1, kickLevel, time, null);
    },
    // A closed hat on `side`, through its low-pass, set to `cutoffHz` as it plays.
    hat(side: HatSide, cutoffHz: number, time: number) {
      hats[side].filter.frequency.setValueAtTime(cutoffHz, time);
      playSample(voices, hat, 1, hats[side].level, time, null);
    },
    dispose() {
      voices.dispose();
      for (const node of nodes) node.dispose();
    },
  };
}
