// The Tone.js side of the mix, shared by the walk (tonePlayback.ts) and the zone preview (apps/admin). Through
// rn-web-audio-compat, which gives the same API on web and on a device and keeps Tone's clock running with the screen
// locked.
//
// A Strudel cycle was 2 s, which is one 4/4 bar at Tone's 120 BPM: '1m' in a zone is what a cycle was.
import { startTone } from 'rn-web-audio-compat/tone';
import * as Tone from 'tone';
import type { MixerAudio } from './playback';

export const toneMixerAudio: MixerAudio = {
  createBus() {
    const gain = new Tone.Gain(0).toDestination();
    return {
      output: gain,
      rampTo: (level, seconds) => gain.gain.rampTo(level, seconds),
      dispose: () => gain.dispose(),
    };
  },
  // Tone's context timers run on its clock, never on a JS timer, which would freeze with the screen locked on Android.
  after: (seconds, callback) => {
    Tone.getContext().setTimeout(callback, seconds);
  },
};

// Starts the audio context. Call it from a click on web, where browsers only start audio from a user gesture.
export async function startWalkAudio(): Promise<void> {
  await startTone();
}

// The walk's transport, at its tempo.
export function walkTransport() {
  const transport = Tone.getTransport();
  transport.bpm.value = 120;
  transport.timeSignature = 4;
  return transport;
}

export function setOutputMuted(muted: boolean): void {
  Tone.getDestination().mute = muted;
}
