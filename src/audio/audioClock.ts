// React Native Android drives JS timers (setInterval/setTimeout) from the
// display's Choreographer frame callback, which stops when the screen locks
// or the app leaves the foreground. Strudel's scheduler is setInterval-driven,
// so with the default timers the pattern silently stops on lock (audio keeps
// rendering, nothing new gets scheduled). This gives Strudel a replacement
// setInterval/clearInterval clocked by the audio render thread instead: a
// silent worklet source ticks every ~10ms of audio time and hops to the JS
// thread via scheduleOnRN, which posts to the JS thread's queue directly and
// doesn't depend on frame callbacks.

import type { AudioContext } from 'react-native-audio-api';
import { createSynchronizable, scheduleOnRN } from 'react-native-worklets';

const TICK_SECONDS = 0.01;

interface ClockTimer {
  fn: () => void;
  ms: number;
  next: number;
}

export interface AudioClock {
  setInterval: (fn: () => void, ms: number) => number;
  clearInterval: (id: number) => void;
}

export function createAudioClock(context: AudioContext): AudioClock {
  const timers = new Map<number, ClockTimer>();
  let nextId = 1;

  const onTick = (): void => {
    const now = Date.now();
    timers.forEach((timer) => {
      if (now >= timer.next) {
        timer.next = now - timer.next > timer.ms * 4 ? now + timer.ms : timer.next + timer.ms;
        timer.fn();
      }
    });
  };

  const lastBucket = createSynchronizable(-1);
  const tickSeconds = TICK_SECONDS;
  const notify = onTick;
  const schedule = scheduleOnRN;

  const source = context.createWorkletSourceNode((_audioData, _frames, currentTime) => {
    'worklet';
    try {
      const bucket = Math.floor(currentTime / tickSeconds);
      if (bucket !== lastBucket.getBlocking()) {
        lastBucket.setBlocking(bucket);
        schedule(notify);
      }
    } catch {
      // never let an exception escape the audio callback
    }
  }, 'AudioRuntime');
  source.connect(context.destination);
  source.start();

  return {
    setInterval: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { fn, ms, next: Date.now() + ms });
      return id;
    },
    clearInterval: (id) => {
      timers.delete(id);
    },
  };
}
