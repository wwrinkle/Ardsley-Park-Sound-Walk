// A synthesized kick drum, the analog drum machine way: a sine whose pitch drops fast from a knock into a low thump,
// dying away over about a third of a second. No samples, so nothing to license.
import * as Tone from 'tone';
import { perSampleRate } from '../music/perSampleRate';

const LENGTH_S = 0.45;
// The pitch falls from START_HZ toward END_HZ, by 1/e every DROP_S.
const START_HZ = 160;
const END_HZ = 48;
const DROP_S = 0.035;
// The body dies away by 1/e every BODY_S.
const BODY_S = 0.12;
// The peak level.
const PEAK = 0.9;

export function kickSamples(sampleRate: number): Float32Array {
  const length = Math.round(LENGTH_S * sampleRate);
  const kick = new Float32Array(length);
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const hz = END_HZ + (START_HZ - END_HZ) * Math.exp(-t / DROP_S);
    phase += (2 * Math.PI * hz) / sampleRate;
    // A 1 ms fade in, so the hit doesn't click; the last 30 ms fade to nothing.
    const edges = Math.min(1, t / 0.001, (LENGTH_S - t) / 0.03);
    kick[i] = PEAK * edges * Math.exp(-t / BODY_S) * Math.sin(phase);
  }
  return kick;
}

const kickFor = perSampleRate((rate) => kickSamples(rate));

// The kick's samples for this context, worked out once.
export function kickBuffer(): Tone.ToneAudioBuffer {
  return new Tone.ToneAudioBuffer().fromArray(kickFor(Tone.getContext().sampleRate));
}
