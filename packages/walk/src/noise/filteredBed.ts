// A bed of filtered white noise (under the playground and around it): one long note every four bars, overlapping the
// next by its two-second fade. Each note has its own level and brightness, from two slow waves.
import * as Tone from 'tone';
import type { ZoneOutput } from '../behaviors/types';
import { perSampleRate } from '../music/perSampleRate';
import { barSeconds, TRANSPORT_BPM } from '../music/tempo';
import { createVoices } from '../music/voices';
import { wave } from '../music/wave';

const NOTE_BARS = 4;
// The transport's bar: the notes start on its bars (`${NOTE_BARS}m`), so the bed keeps the walk's tempo.
const BAR_S = barSeconds(TRANSPORT_BPM);
const NOTE_S = NOTE_BARS * BAR_S;
const FADE_S = 2;

// Level and filter cutoff of the k-th note, read from the waves as it starts.
export function bedNote(k: number): { gain: number; cutoff: number } {
  const start = k * NOTE_BARS;
  return {
    gain: 0.15 - 0.1 * wave(start, 2.5),
    cutoff: 700 + 300 * wave(start, 1.5),
  };
}

// The same two-second loop of noise each time, so a note fading into the next is a smooth crossfade.
const noiseLoop = perSampleRate((sampleRate) =>
  Float32Array.from({ length: 2 * sampleRate }, () => Math.random() * 2 - 1),
);

export function createFilteredBed(output: ZoneOutput): { dispose: () => void } {
  const voices = createVoices();
  const buffer = new Tone.ToneAudioBuffer().fromArray(noiseLoop(Tone.getContext().sampleRate));
  const transport = Tone.getTransport();
  const loop = new Tone.Loop((time) => {
    const { gain, cutoff } = bedNote(Math.round(transport.getSecondsAtTime(time) / NOTE_S));
    const source = new Tone.ToneBufferSource({ url: buffer, loop: true });
    const amp = new Tone.Gain(0);
    const filter = new Tone.Filter({ type: 'lowpass', frequency: cutoff, Q: 1, rolloff: -12 });
    source.chain(amp, filter, output);
    const level = 0.3 * gain;
    const end = time + NOTE_S + FADE_S;
    amp.gain.setValueAtTime(0, time);
    amp.gain.linearRampToValueAtTime(level, time + FADE_S);
    amp.gain.setValueAtTime(level, time + NOTE_S);
    amp.gain.linearRampToValueAtTime(0, end);
    source.start(time);
    source.stop(end);
    voices.add([source, amp, filter], end);
  }, `${NOTE_BARS}m`).start(0);
  return {
    dispose: () => {
      loop.dispose();
      voices.dispose();
      buffer.dispose();
    },
  };
}
