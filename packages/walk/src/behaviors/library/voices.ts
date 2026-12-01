import * as Tone from 'tone';
import { createRoom } from '../../music/room';
import { createVoices, playPitchedSample, playSample } from '../../music/voices';
import { rideBuffer } from '../../noise/ride';
import type { ZoneOutput } from '../types';

const HARPSICHORD_LEVEL = 0.5;
// The melody and the bass, each against the harpsichord's level.
const MELODY_LEVEL = 2.5;
const BASS_LEVEL = 0.65;
// How much of the harpsichord goes into the room, and how long the room rings, in seconds.
const ROOM_SEND = 0.5;
const ROOM_DECAY_S = 4;
// The brown noise pulses: low-passed, swelling in over 50 ms, settling to 80% over 300 ms, and dying away over 300 ms.
const BROWN_LEVEL = 0.8;
const BROWN_ENVELOPE = { attack: 0.05, decay: 0.3, sustain: 0.8, release: 0.3 };
const RIDE_LEVEL = 0.5;

// Pan from 0 (left) to 1 (right), as Tone's -1 to 1.
const toPan = (pan: number) => pan * 2 - 1;

// The zone's harpsichord (the FluidR3 GM soundfont's), softened by a low-pass, in a long room; pulses of brown noise;
// and a synthesized ride.
export default function createLibraryVoices(output: ZoneOutput) {
  const voices = createVoices();
  const room = createRoom(ROOM_DECAY_S);
  room.connect(output);

  const harpsichordLevel = new Tone.Gain(HARPSICHORD_LEVEL);
  const harpsichordFilter = new Tone.Filter({ type: 'lowpass', frequency: 1500, Q: 0.1, rolloff: -12 });
  const harpsichordSend = new Tone.Gain(ROOM_SEND);
  harpsichordLevel.connect(harpsichordFilter);
  harpsichordFilter.connect(output);
  harpsichordFilter.chain(harpsichordSend, room);
  const melodyLevel = new Tone.Gain(MELODY_LEVEL).connect(harpsichordLevel);
  const bassLevel = new Tone.Gain(BASS_LEVEL).connect(harpsichordLevel);

  // One brown noise runs throughout; each pulse opens the envelope.
  const brownNoise = new Tone.Noise('brown');
  const brownFilter = new Tone.Filter({ type: 'lowpass', frequency: 500 });
  const brownEnvelope = new Tone.AmplitudeEnvelope(BROWN_ENVELOPE);
  const brownLevel = new Tone.Gain(BROWN_LEVEL);
  brownNoise.chain(brownFilter, brownEnvelope, brownLevel, output);
  brownNoise.start();

  const ride = rideBuffer();
  const rideLevel = new Tone.Gain(RIDE_LEVEL).connect(output);

  // A note through a panner of its own, which goes with the note.
  const panned = (pan: number, destination: Tone.ToneAudioNode, endS: number) => {
    const panner = new Tone.Panner(toPan(pan)).connect(destination);
    voices.add([panner], endS);
    return panner;
  };

  return {
    harpsichord(midi: number, holdS: number, time: number) {
      playPitchedSample(voices, 'harpsichord', midi, harpsichordLevel, time, holdS);
    },
    // The melody, placed in the stereo field.
    melody(midi: number, holdS: number, time: number, pan: number) {
      const panner = panned(pan, melodyLevel, time + holdS + 0.01);
      playPitchedSample(voices, 'harpsichord', midi, panner, time, holdS);
    },
    bass(midi: number, holdS: number, time: number) {
      playPitchedSample(voices, 'harpsichord', midi, bassLevel, time, holdS);
    },
    brown(holdS: number, time: number) {
      brownEnvelope.triggerAttackRelease(holdS, time);
    },
    ride(time: number, pan: number) {
      playSample(voices, ride, 1, panned(pan, rideLevel, time + ride.duration + 0.01), time, null);
    },
    dispose() {
      voices.dispose();
      for (const node of [
        harpsichordLevel,
        harpsichordFilter,
        harpsichordSend,
        melodyLevel,
        bassLevel,
        room,
        brownNoise,
        brownFilter,
        brownEnvelope,
        brownLevel,
        rideLevel,
        ride,
      ])
        node.dispose();
    },
  };
}
