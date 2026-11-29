import * as Tone from 'tone';
import { createRoom } from '../../music/room';
import { createVoices, playPitchedSample } from '../../music/voices';
import type { ZoneOutput } from '../types';

const HARPSICHORD_LEVEL = 0.5;
const ROOM_SEND = 0.25;

// The zone's harpsichord (the FluidR3 GM soundfont's), with a little of it sent into a room.
export default function createLibraryVoices(output: ZoneOutput) {
  const voices = createVoices();
  const room = createRoom(2);
  room.connect(output);

  const harpsichordLevel = new Tone.Gain(HARPSICHORD_LEVEL);
  const harpsichordSend = new Tone.Gain(ROOM_SEND);
  harpsichordLevel.connect(output);
  harpsichordLevel.chain(harpsichordSend, room);

  return {
    harpsichord(midi: number, holdS: number, time: number) {
      playPitchedSample(voices, 'harpsichord', midi, harpsichordLevel, time, holdS);
    },
    dispose() {
      voices.dispose();
      for (const node of [harpsichordLevel, harpsichordSend, room]) node.dispose();
    },
  };
}
