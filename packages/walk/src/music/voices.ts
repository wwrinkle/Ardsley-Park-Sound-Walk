import * as Tone from 'tone';
import { pitchedSample } from '../samples';

type Disposable = { dispose(): unknown };

// Short-lived notes: each note's nodes are disposed once it has finished, on the audio clock (so with the screen locked
// too), or all at once when the zone goes.
export function createVoices() {
  const active = new Set<() => void>();
  return {
    // `end`: the audio-context time the note is silent.
    add(nodes: readonly Disposable[], end: number) {
      const release = () => {
        if (!active.delete(release)) return;
        for (const node of nodes) node.dispose();
      };
      active.add(release);
      const context = Tone.getContext();
      context.setTimeout(release, Math.max(0, end + 0.1 - context.currentTime));
    },
    dispose() {
      for (const release of [...active]) release();
    },
  };
}

// A pitch scoop: the note starts `semitones` flat and slides up to its pitch over `attackS` (Strudel's penv and
// patt, with panchor 1).
export type Scoop = { semitones: number; attackS: number };

// Plays a sample once into `destination`: for `holdS` and a quick release, or to its end with null.
export function playSample(
  voices: ReturnType<typeof createVoices>,
  buffer: Tone.ToneAudioBuffer,
  rate: number,
  destination: Tone.ToneAudioNode,
  time: number,
  holdS: number | null,
  scoop?: Scoop,
) {
  const source = new Tone.ToneBufferSource({ url: buffer, playbackRate: rate });
  if (scoop) {
    source.playbackRate.setValueAtTime(rate * 2 ** (-scoop.semitones / 12), time);
    source.playbackRate.linearRampToValueAtTime(rate, time + scoop.attackS);
  }
  const amp = new Tone.Gain(0);
  source.chain(amp, destination);
  const hold = holdS ?? buffer.duration / rate;
  const end = time + hold + 0.01;
  amp.gain.setValueAtTime(0, time);
  amp.gain.linearRampToValueAtTime(1, time + 0.001);
  amp.gain.setValueAtTime(1, time + hold);
  amp.gain.linearRampToValueAtTime(0, end);
  source.start(time);
  source.stop(end);
  voices.add([source, amp], end);
}

// Plays an instrument's recording nearest `midi`, pitched to it, for `holdS`. Nothing until the bank has loaded.
export function playPitchedSample(
  voices: ReturnType<typeof createVoices>,
  bank: string,
  midi: number,
  destination: Tone.ToneAudioNode,
  time: number,
  holdS: number,
  scoop?: Scoop,
) {
  const sample = pitchedSample(bank, midi);
  if (sample) playSample(voices, sample.buffer, sample.rate, destination, time, holdS, scoop);
}
