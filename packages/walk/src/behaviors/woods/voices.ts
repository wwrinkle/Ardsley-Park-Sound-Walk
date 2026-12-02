import * as Tone from 'tone';
import { createRoom } from '../../music/room';
import { createVoices, playPitchedSample } from '../../music/voices';

// TODO: levels to set by ear.
const DULCIMER_LEVEL = 0.8;
const RECORDER_LEVEL = 0.8;
// The dulcimer's low-pass resonance.
const DULCIMER_Q = 1;
// The recorder's room (room .4, roomfade 1.4).
const RECORDER_SEND = 0.4;
const RECORDER_ROOM_DECAY_S = 1.4;

// The Darkest Point theme's instruments: the dulcimer, each note through a low-pass of its own, and the recorder,
// bit-crushed into a small room. `output` is the theme's gain.
export default function createWoodsVoices(output: Tone.ToneAudioNode) {
  const voices = createVoices();
  const nodes: { dispose(): unknown }[] = [];
  const own = <T extends { dispose(): unknown }>(node: T): T => {
    nodes.push(node);
    return node;
  };

  const dulcimerLevel = own(new Tone.Gain(DULCIMER_LEVEL)).connect(output);
  const crusher = own(new Tone.BitCrusher(6));
  const recorderLevel = own(new Tone.Gain(RECORDER_LEVEL));
  recorderLevel.chain(crusher, output);
  crusher.chain(own(new Tone.Gain(RECORDER_SEND)), own(createRoom(RECORDER_ROOM_DECAY_S)), output);

  return {
    dulcimer(midi: number, holdS: number, cutoffHz: number, time: number) {
      const filter = new Tone.Filter({ type: 'lowpass', frequency: cutoffHz, Q: DULCIMER_Q, rolloff: -12 });
      filter.connect(dulcimerLevel);
      voices.add([filter], time + holdS + 0.05);
      playPitchedSample(voices, 'dulcimer', midi, filter, time, holdS);
    },
    // The crush is the line's: each note sets it as it starts (the notes don't overlap).
    recorder(midi: number, holdS: number, bits: number, time: number) {
      crusher.bits.setValueAtTime(bits, time);
      playPitchedSample(voices, 'recorder', midi, recorderLevel, time, holdS);
    },
    dispose() {
      voices.dispose();
      for (const node of nodes) node.dispose();
    },
  };
}
