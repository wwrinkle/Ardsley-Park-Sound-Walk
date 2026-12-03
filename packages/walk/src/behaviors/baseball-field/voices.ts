import * as Tone from 'tone';
import { createRoom } from '../../music/room';
import { createVoices, playPitchedSample, playSample } from '../../music/voices';
import { hatBuffer } from '../../noise/hats';
import { kickBuffer } from '../../noise/kick';
import type { ZoneOutput } from '../types';

// TODO: levels to set by ear. The organ's is the sketch's postgain .8 scaled like the hockey rink's organ.
const ORGAN_LEVEL = 0.5;
// The kick: low-passed at 700 Hz, at the sketch's postgain .7 scaled like the hockey rink's kick.
const KICK_LEVEL = 0.5;
const KICK_CUTOFF_HZ = 700;
// The hats, and their room (room .6).
const HAT_LEVEL = 0.6;
const HAT_SEND = 0.6;
const HAT_ROOM_DECAY_S = 2;

// The baseball field's instruments: the rock organ (the FluidR3 GM soundfont's), a synthesized kick and synthesized
// closed hats.
export default function createBaseballVoices(output: ZoneOutput) {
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
  const hatLevel = own(new Tone.Gain(HAT_LEVEL));
  const hatFilter = own(new Tone.Filter({ type: 'lowpass', frequency: 1000, Q: 1, rolloff: -12 }));
  hatLevel.chain(hatFilter, output);
  hatFilter.chain(own(new Tone.Gain(HAT_SEND)), own(createRoom(HAT_ROOM_DECAY_S)), output);

  return {
    organ(midi: number, holdS: number, time: number) {
      playPitchedSample(voices, 'rock_organ', midi, organLevel, time, holdS);
    },
    kick(time: number) {
      playSample(voices, kick, 1, kickLevel, time, null);
    },
    // A closed hat through the hats' low-pass, set to `cutoffHz` as it plays.
    hat(cutoffHz: number, time: number) {
      hatFilter.frequency.setValueAtTime(cutoffHz, time);
      playSample(voices, hat, 1, hatLevel, time, null);
    },
    dispose() {
      voices.dispose();
      for (const node of nodes) node.dispose();
    },
  };
}
