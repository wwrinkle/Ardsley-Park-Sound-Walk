import * as Tone from 'tone';
import { createRoom } from '../../music/room';
import { midiToHz } from '../../music/scale';
import { createVoices } from '../../music/voices';
import type { ZoneOutput } from '../types';

// The modulator's ratio to the note, a little detuned half the time.
const HARMONICITIES = [3.95, 4] as const;
export type Harmonicity = 0 | 1;
const FM_DEPTH = 5.5;
const BELL_LEVEL = 0.24;
// A bell is held for a bar, then rings out.
const HOLD_S = 2;
const RING_S = 4;
// Where the brightness has fallen to by the end of the hold. It then drops away quickly, leaving a plain sine.
const FM_AT_HOLD = 0.101;
const FM_FLOOR = 0.001;
const FM_DROP_S = 0.01;
const ATTACK_S = 0.001;

// The bells' voices and their room, connected to `output`. Each note is its own short-lived FM pair: Tone's FMSynth
// can't do this brightness curve, whose exponential decay lasts the whole bar.
export default function createBells(output: ZoneOutput) {
  const level = new Tone.Gain(BELL_LEVEL);
  const filter = new Tone.Filter({ type: 'lowpass', frequency: 100, Q: 1, rolloff: -12 });
  const send = new Tone.Gain(0.8);
  const room = createRoom(3);
  level.connect(filter);
  filter.connect(output);
  filter.chain(send, room, output);
  const voices = createVoices();

  return {
    play(midi: number, time: number, harmonicity: Harmonicity) {
      const hz = midiToHz(midi);
      const modulatorHz = hz * HARMONICITIES[harmonicity];
      const carrier = new Tone.Oscillator(hz, 'sine');
      const amp = new Tone.Gain(0);
      const modulator = new Tone.Oscillator(modulatorHz, 'sine');
      const brightness = new Tone.Gain(FM_FLOOR);
      const depth = new Tone.Gain(FM_DEPTH * modulatorHz);
      modulator.chain(brightness, depth);
      depth.connect(carrier.frequency);
      carrier.chain(amp, level);

      const holdEnd = time + HOLD_S;
      const end = holdEnd + RING_S;
      amp.gain.setValueAtTime(0, time);
      amp.gain.linearRampToValueAtTime(1, time + ATTACK_S);
      amp.gain.linearRampToValueAtTime(0.5, holdEnd);
      amp.gain.linearRampToValueAtTime(0, end);
      brightness.gain.setValueAtTime(FM_FLOOR, time);
      brightness.gain.exponentialRampToValueAtTime(1, time + ATTACK_S);
      brightness.gain.exponentialRampToValueAtTime(FM_AT_HOLD, holdEnd);
      brightness.gain.exponentialRampToValueAtTime(FM_FLOOR, holdEnd + FM_DROP_S);
      carrier.start(time).stop(end);
      modulator.start(time).stop(end);

      voices.add([carrier, amp, modulator, brightness, depth], end);
    },
    dispose() {
      voices.dispose();
      level.dispose();
      filter.dispose();
      send.dispose();
      room.dispose();
    },
  };
}
