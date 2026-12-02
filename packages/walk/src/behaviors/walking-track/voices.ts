import * as Tone from 'tone';
import { midiToHz } from '../../music/scale';
import { createRoom } from '../../music/room';
import { createVoices, playPitchedSample, playSample } from '../../music/voices';
import { clapBuffer } from '../../noise/clap';
import { hatBuffer } from '../../noise/hats';
import { kickBuffer } from '../../noise/kick';
import { rideBuffer } from '../../noise/ride';
import { sampleClip } from '../../samples';
import type { ZoneOutput } from '../types';
import type { TrackEvent, Voice } from './parts';
import { LAP_VOICE, lapClip } from './pattern';

// Each voice's level, for an event at the sketch's gain 1. TODO: first guesses, to set by ear (the sketch's gains
// were for the JD-990's samples and Strudel's soundfonts).
const LEVELS: Record<Voice, number> = {
  kick: 0.25,
  hat: 0.4,
  ride: 0.3,
  tambourine: 0.2,
  clap: 0.4,
  noise: 0.15,
  piano: 0.8,
  pianoPad: 0.5,
  bass: 0.25,
  lead: 0.4,
  saw: 0.02,
  bird: 0.8,
  sitar: 0.8,
};
// The sampled voices' packs.
export const PACKS: Partial<Record<Voice, string>> = {
  piano: 'piano',
  pianoPad: 'piano',
  lead: 'pan_flute',
  bird: 'bird_tweet',
  sitar: 'sitar',
};
// piano3: low-passed at 1.2 kHz, half into a room (room .5, rsize 4).
const PAD_CUTOFF_HZ = 1200;
const PAD_SEND = 0.5;
const PAD_ROOM_DECAY_S = 4;
// leadLine2's supersaw, low-passed at 1 kHz.
const SAW_CUTOFF_HZ = 1000;
const SYNTH_ENVELOPE = { attack: 0.005, decay: 0.1, sustain: 0.7, release: 0.05 };
// The lap announcements: bit-crushed to 6 bits, with a little of the clean voice under it, then made fuller with a
// stereo chorus and a short room.
const VOICE_LEVEL = 0.8;
const VOICE_BITS = 6;
const VOICE_CRUSH = 0.8;
const VOICE_CHORUS = { frequency: 1.5, delayTime: 3.5, depth: 0.7, spread: 180, wet: 0.5 };
const VOICE_SEND = 0.3;
const VOICE_ROOM_DECAY_S = 1.5;

// The track's instruments: the synthesized drums, pink noise, piano, the triangle bass, the pan flute lead, the supersaw,
// the bird tweet and sitar, and the bit-crushed lap voice.
export default function createTrackVoices(output: ZoneOutput) {
  const voices = createVoices();
  const nodes: { dispose(): unknown }[] = [];
  const own = <T extends { dispose(): unknown }>(node: T): T => {
    nodes.push(node);
    return node;
  };

  const inputs = Object.fromEntries(
    (Object.keys(LEVELS) as Voice[]).map((voice) => [voice, own(new Tone.Gain(LEVELS[voice]))]),
  ) as Record<Voice, Tone.Gain>;
  for (const voice of Object.keys(inputs) as Voice[]) {
    if (voice === 'pianoPad' || voice === 'saw') continue;
    inputs[voice].connect(output);
  }
  const padFilter = own(new Tone.Filter({ type: 'lowpass', frequency: PAD_CUTOFF_HZ, rolloff: -12 }));
  inputs.pianoPad.chain(padFilter, output);
  padFilter.chain(own(new Tone.Gain(PAD_SEND)), own(createRoom(PAD_ROOM_DECAY_S)), output);
  inputs.saw.chain(own(new Tone.Filter({ type: 'lowpass', frequency: SAW_CUTOFF_HZ, rolloff: -12 })), output);

  const buffers: Partial<Record<Voice, Tone.ToneAudioBuffer>> = {
    kick: own(kickBuffer()),
    hat: own(hatBuffer('closed')),
    tambourine: own(hatBuffer('open')),
    ride: own(rideBuffer()),
    clap: own(clapBuffer()),
  };

  // One pink noise runs throughout; a noise event opens its gate for the event's length.
  const noiseGate = own(new Tone.Gain(0)).connect(inputs.noise);
  own(new Tone.Noise('pink')).connect(noiseGate).start();

  const bass = own(new Tone.Synth({ oscillator: { type: 'triangle' }, envelope: SYNTH_ENVELOPE })).connect(inputs.bass);
  const saw = own(
    new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'fatsawtooth', count: 3, spread: 30 },
      envelope: SYNTH_ENVELOPE,
    }),
  ).connect(inputs.saw);

  const voiceIn = own(new Tone.Gain(VOICE_LEVEL));
  const crusher = own(new Tone.BitCrusher(VOICE_BITS));
  crusher.wet.value = VOICE_CRUSH;
  const chorus = own(new Tone.Chorus(VOICE_CHORUS)).start();
  voiceIn.chain(crusher, chorus, output);
  chorus.chain(own(new Tone.Gain(VOICE_SEND)), own(createRoom(VOICE_ROOM_DECAY_S)), output);

  // An event's gain, as a gain of its own (none at the sketch's 1), going with the event.
  const destination = (voice: Voice, gain: number, end: number): Tone.ToneAudioNode => {
    if (gain === 1) return inputs[voice];
    const level = new Tone.Gain(gain).connect(inputs[voice]);
    voices.add([level], end);
    return level;
  };

  return {
    // `barS`: how long the bar is, in seconds; `time`: when it starts.
    play(event: TrackEvent, barS: number, time: number) {
      const start = time + event.at * barS;
      const holdS = event.length * barS;
      const { voice, gain, midi } = event;
      if (voice === 'noise') {
        noiseGate.gain.setValueAtTime(0, start);
        noiseGate.gain.linearRampToValueAtTime(gain, start + 0.005);
        noiseGate.gain.setValueAtTime(gain, start + holdS - 0.01);
        noiseGate.gain.linearRampToValueAtTime(0, start + holdS);
        return;
      }
      if (voice === 'bass' && midi !== undefined) {
        // Its gains (2 and 2.5) as velocities.
        bass.triggerAttackRelease(midiToHz(midi), holdS, start, gain / 2.5);
        return;
      }
      if (voice === 'saw' && midi !== undefined) {
        saw.triggerAttackRelease(midiToHz(midi), holdS, start, Math.min(1, gain / 12.5));
        return;
      }
      const buffer = buffers[voice];
      if (buffer) {
        playSample(voices, buffer, 1, destination(voice, gain, start + buffer.duration), start, null);
        return;
      }
      const pack = PACKS[voice];
      if (pack && midi !== undefined)
        playPitchedSample(voices, pack, midi, destination(voice, gain, start + holdS), start, holdS);
    },
    announce(lap: number, time: number) {
      const clip = sampleClip(LAP_VOICE, lapClip(lap));
      if (clip) playSample(voices, clip, 1, voiceIn, time, null);
    },
    dispose() {
      saw.releaseAll();
      voices.dispose();
      for (const node of nodes) node.dispose();
    },
  };
}
