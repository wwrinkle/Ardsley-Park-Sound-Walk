import * as Tone from 'tone';
import { hatBuffer } from '../../noise/hats';
import { createRoom } from '../../music/room';
import { createVoices, playPitchedSample, playSample } from '../../music/voices';
import type { ZoneOutput } from '../types';

// The zone's instruments, sharing one room: marimba and bass doubled, celesta and organ doubled, closed and open hats.
export default function createPlaygroundVoices(output: ZoneOutput) {
  const voices = createVoices();
  const room = createRoom(2);
  room.connect(output);
  const send = (amount: number) => new Tone.Gain(amount).connect(room);

  const bassFilter = new Tone.Filter({ type: 'lowpass', frequency: 350, Q: 1, rolloff: -12 });
  const bassPost = new Tone.Gain(0.4);
  const bassSend = send(0.3);
  bassFilter.connect(bassPost);
  bassPost.connect(output);
  bassPost.connect(bassSend);
  const marimbaLevel = new Tone.Gain(0.8).connect(bassFilter);
  const bassLevel = new Tone.Gain(0.8).connect(bassFilter);

  const melodyPost = new Tone.Gain(0.5);
  const melodySend = send(0.4);
  melodyPost.connect(output);
  melodyPost.connect(melodySend);
  const celestaLevel = new Tone.Gain(0.1).connect(melodyPost);
  // 0.8, less 3.7 dB: this organ recording is that much louder than the one the melody was balanced with.
  const organLevel = new Tone.Gain(0.52).connect(melodyPost);

  const hatFilter = new Tone.Filter({ type: 'lowpass', frequency: 2750, Q: 1, rolloff: -12 });
  const hatLevel = new Tone.Gain(0.8).connect(hatFilter);
  const hatSend = send(0.2);
  hatFilter.connect(output);
  hatFilter.connect(hatSend);
  const openFilter = new Tone.Filter({ type: 'lowpass', frequency: 900, Q: 1, rolloff: -12 });
  const openLevel = new Tone.Gain(0.4).connect(openFilter);
  const openSend = send(0.3);
  openFilter.connect(output);
  openFilter.connect(openSend);
  const closedHat = hatBuffer('closed');
  const openHat = hatBuffer('open');

  return {
    bass(midi: number, holdS: number, time: number) {
      playPitchedSample(voices, 'marimba', midi, marimbaLevel, time, holdS);
      playPitchedSample(voices, 'electric_bass_finger', midi, bassLevel, time, holdS);
    },
    melody(midi: number, holdS: number, time: number) {
      playPitchedSample(voices, 'celesta', midi, celestaLevel, time, holdS);
      playPitchedSample(voices, 'percussive_organ', midi, organLevel, time, holdS);
    },
    // A closed hat through a lowpass at `cutoff` Hz.
    hat(cutoff: number, time: number) {
      hatFilter.frequency.setValueAtTime(cutoff, time);
      playSample(voices, closedHat, 1, hatLevel, time, null);
    },
    openHat(time: number) {
      playSample(voices, openHat, 1, openLevel, time, null);
    },
    dispose() {
      voices.dispose();
      for (const node of [
        bassFilter,
        bassPost,
        bassSend,
        marimbaLevel,
        bassLevel,
        melodyPost,
        melodySend,
        celestaLevel,
        organLevel,
        hatFilter,
        hatLevel,
        hatSend,
        openFilter,
        openLevel,
        openSend,
        closedHat,
        openHat,
        room,
      ]) {
        node.dispose();
      }
    },
  };
}
