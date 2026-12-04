// Plays the zone debug's events (zoneDebug.ts) on the transport, a half second at a time.
import type { Zone } from '@ardsley-park-sound-walk/core';
import * as Tone from 'tone';
import { createVoices, playSample } from '../music/voices';
import { sampleClip } from '../samples';
import type { WalkValues } from '../values/walkValues';
import { zoneDebugEvents, type ZoneDebug } from './zoneDebug';

const STEP_S = 0.5;
// Each noise pulse: a quick attack and a short fall to 60%, held for its step.
const NOISE_LEVEL = 0.3;

export type ZoneDebugPlayer = {
  setScene(zones: Zone[], values: WalkValues, debug: ZoneDebug): void;
  dispose(): void;
};

export function createZoneDebugPlayer(): ZoneDebugPlayer {
  const voices = createVoices();
  const output = new Tone.Gain(1).toDestination();
  let scene: { zones: Zone[]; values: WalkValues; debug: ZoneDebug } | null = null;
  const transport = Tone.getTransport();

  const noise = (gain: number, time: number) => {
    const source = new Tone.Noise('pink');
    const amp = new Tone.Gain(0);
    source.chain(amp, output);
    const peak = NOISE_LEVEL * gain;
    const end = time + STEP_S + 0.01;
    amp.gain.setValueAtTime(0, time);
    amp.gain.linearRampToValueAtTime(peak, time + 0.001);
    amp.gain.linearRampToValueAtTime(peak * 0.6, time + 0.051);
    amp.gain.setValueAtTime(peak * 0.6, time + STEP_S);
    amp.gain.linearRampToValueAtTime(0, end);
    source.start(time).stop(end);
    voices.add([source, amp], end);
  };

  const clip = (name: string, index: number, gain: number, time: number) => {
    const buffer = sampleClip(name, index);
    if (!buffer) return;
    const level = new Tone.Gain(gain).connect(output);
    playSample(voices, buffer, 1, level, time, null);
    voices.add([level], time + buffer.duration + 0.02);
  };

  const loop = new Tone.Loop((time) => {
    if (!scene) return;
    const step = Math.round(transport.getSecondsAtTime(time) / STEP_S);
    for (const event of zoneDebugEvents(scene.zones, scene.values, scene.debug, step)) {
      if (event.kind === 'noise') noise(event.gain, time);
      else clip(event.name, event.index, event.gain, time);
    }
  }, STEP_S).start(0);

  return {
    setScene(zones, values, debug) {
      scene = { zones, values, debug };
    },
    dispose() {
      loop.dispose();
      voices.dispose();
      output.dispose();
    },
  };
}
