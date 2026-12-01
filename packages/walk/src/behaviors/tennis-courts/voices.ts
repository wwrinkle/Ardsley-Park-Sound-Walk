import * as Tone from 'tone';
import { perSampleRate } from '../../music/perSampleRate';
import { createRoom } from '../../music/room';
import { midiToHz } from '../../music/scale';
import { createVoices, playPitchedSample } from '../../music/voices';
import type { ZoneOutput } from '../types';

// The same short burst of white noise for every net hit, which is what makes it sound like one net.
const NET_NOISE_S = 0.1;
const netNoise = perSampleRate((sampleRate) =>
  Float32Array.from({ length: Math.round(NET_NOISE_S * sampleRate) }, () => Math.random() * 2 - 1),
);

const randomLevel = () => 0.3 * (0.4 + Math.random() * 0.3);

// The zone's instruments, sharing one room: the ball, the net and the accordion.
export default function createTennisVoices(output: ZoneOutput) {
  const voices = createVoices();
  const room = createRoom(2);
  room.connect(output);

  const ballBus = new Tone.Gain(1);
  const ballSend = new Tone.Gain(0.12);
  ballBus.connect(output);
  ballBus.chain(ballSend, room);

  const netFilter = new Tone.Filter({ type: 'bandpass', frequency: midiToHz(92), Q: 3.7, rolloff: -12 });
  const netSend = new Tone.Gain(0.35);
  netFilter.connect(output);
  netFilter.chain(netSend, room);
  const noise = new Tone.ToneAudioBuffer().fromArray(netNoise(Tone.getContext().sampleRate));

  const accordionLevel = new Tone.Gain(0.05 * 1.5);
  const accordionFilter = new Tone.Filter({ type: 'lowpass', frequency: 1300, Q: 0.6, rolloff: -24 });
  const accordionSend = new Tone.Gain(0.2);
  accordionLevel.connect(accordionFilter);
  accordionFilter.connect(output);
  accordionFilter.chain(accordionSend, room);

  return {
    ball(midi: number, time: number) {
      const osc = new Tone.Oscillator(midiToHz(midi), 'sine');
      const amp = new Tone.Gain(0);
      osc.chain(amp, ballBus);
      // A quick pitch drop of 9.4 semitones is the bounce.
      osc.detune.setValueAtTime(940, time);
      osc.detune.linearRampToValueAtTime(0, time + 0.023);
      const level = randomLevel();
      amp.gain.setValueAtTime(0, time);
      amp.gain.linearRampToValueAtTime(level, time + 0.001);
      amp.gain.linearRampToValueAtTime(0, time + 0.016);
      const end = time + 0.03;
      osc.start(time).stop(end);
      voices.add([osc, amp], end);
    },
    // A hit of the net's noise, held `holdS` (cut short at its decay), with `send` of it into the room.
    net(holdS: number, send: number, time: number) {
      const source = new Tone.ToneBufferSource(noise);
      const amp = new Tone.Gain(0);
      source.chain(amp, netFilter);
      netSend.gain.setValueAtTime(send, time);
      const level = randomLevel();
      const decay = 0.05;
      const reached = holdS < decay ? 1 - holdS / decay : 0;
      amp.gain.setValueAtTime(0, time);
      amp.gain.linearRampToValueAtTime(level, time + 0.001);
      amp.gain.linearRampToValueAtTime(level * reached, time + Math.min(holdS, decay));
      const end = time + Math.min(holdS, decay) + 0.01;
      amp.gain.linearRampToValueAtTime(0, end);
      source.start(time);
      source.stop(end);
      voices.add([source, amp], end);
    },
    accordion(midi: number, holdS: number, time: number) {
      playPitchedSample(voices, 'accordion', midi, accordionLevel, time, holdS);
    },
    dispose() {
      voices.dispose();
      for (const node of [
        ballBus,
        ballSend,
        netFilter,
        netSend,
        accordionLevel,
        accordionFilter,
        accordionSend,
        room,
      ]) {
        node.dispose();
      }
      noise.dispose();
    },
  };
}
