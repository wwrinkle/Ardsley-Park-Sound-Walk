import * as Tone from 'tone';
import { createRoom } from '../../music/room';
import { createVoices, playPitchedSample } from '../../music/voices';
import { perSampleRate } from '../../music/perSampleRate';
import { DRONE_PACKS, NOISE_DRIVE, NOISE_FILTER, NOISE_GAIN, NOISE_LINES } from './pattern';

// TODO: levels to set by ear.
const NOISE_LEVEL = 0.5;
const DRONE_LEVEL = 0.8;
// The drone's low-pass (lpf 300) and room (room .1).
const DRONE_CUTOFF_HZ = 300;
const DRONE_SEND = 0.1;
const DRONE_ROOM_DECAY_S = 2;
// A burst's edges, so it doesn't click.
const EDGE_S = 0.002;

const NOISE_S = 2;
const noiseSamples = perSampleRate((sampleRate) =>
  Float32Array.from({ length: NOISE_S * sampleRate }, () => Math.random() * 2 - 1),
);

// The goals' instruments: white noise bursts, each line driven on its own, and the drone of rock organ and picked
// bass. `output` is the goals' gain, which follows the distance.
export default function createGoalVoices(output: Tone.ToneAudioNode) {
  const voices = createVoices();
  const nodes: { dispose(): unknown }[] = [];
  const own = <T extends { dispose(): unknown }>(node: T): T => {
    nodes.push(node);
    return node;
  };

  const noise = own(new Tone.ToneAudioBuffer().fromArray(noiseSamples(Tone.getContext().sampleRate)));
  const noiseLevel = own(new Tone.Gain(NOISE_LEVEL)).connect(output);
  // A line's bursts never overlap, so each line shares one distortion (`dist` drives each sound on its own).
  const lines = NOISE_LINES.map(() => {
    const input = own(new Tone.Gain(NOISE_GAIN));
    input.chain(own(new Tone.Distortion(NOISE_DRIVE)), noiseLevel);
    return input;
  });

  const droneLevel = own(new Tone.Gain(DRONE_LEVEL));
  const droneFilter = own(new Tone.Filter({ type: 'lowpass', frequency: DRONE_CUTOFF_HZ, Q: 1, rolloff: -12 }));
  droneLevel.chain(droneFilter, output);
  droneFilter.chain(own(new Tone.Gain(DRONE_SEND)), own(createRoom(DRONE_ROOM_DECAY_S)), output);

  return {
    // A burst of noise on a line, through a low-pass of its own that opens as it plays.
    burst(line: number, holdS: number, time: number) {
      const source = new Tone.ToneBufferSource({ url: noise });
      const { restHz, envOctaves, attackS } = NOISE_FILTER;
      const filter = new Tone.Filter({ type: 'lowpass', frequency: restHz, Q: 1, rolloff: -12 });
      filter.frequency.setValueAtTime(restHz, time);
      filter.frequency.exponentialRampToValueAtTime(restHz * 2 ** envOctaves, time + attackS);
      const amp = new Tone.Gain(0);
      source.chain(filter, amp, lines[line]);
      const end = time + holdS + EDGE_S;
      amp.gain.setValueAtTime(0, time);
      amp.gain.linearRampToValueAtTime(1, time + EDGE_S);
      amp.gain.setValueAtTime(1, time + holdS);
      amp.gain.linearRampToValueAtTime(0, end);
      // From anywhere in the noise, so no two bursts are the same.
      source.start(time, Math.random() * (NOISE_S - holdS - 0.1));
      source.stop(end);
      voices.add([source, filter, amp], end);
    },
    drone(midi: number, holdS: number, time: number) {
      for (const pack of DRONE_PACKS) playPitchedSample(voices, pack, midi, droneLevel, time, holdS);
    },
    dispose() {
      voices.dispose();
      for (const node of nodes) node.dispose();
    },
  };
}
