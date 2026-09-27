// React Native Android drives JS timers (setInterval/setTimeout) from the
// display's Choreographer frame callback, which stops when the screen locks
// or the app leaves the foreground. Strudel's scheduler is setInterval-driven,
// so with the default timers the pattern silently stops on lock (audio keeps
// rendering, nothing new gets scheduled). This gives Strudel a replacement
// setInterval/clearInterval clocked by the audio render thread instead: a
// silent worklet source ticks every ~10ms of audio time and hops to the JS
// thread via scheduleOnRN, which posts to the JS thread's queue directly and
// doesn't depend on frame callbacks.
//
// Two tick sources, switchable live (optimizations.ts 'nativeClock'):
// - native (default): a looping silent AudioBufferSourceNode whose native
//   onPositionChanged event fires every ~10ms. The event is raised on the
//   audio thread and delivered to the JS thread through the library's event
//   dispatcher (CallInvoker::invokeAsync, the same mechanism scheduleOnRN
//   uses), so no JS runs on the audio thread at all.
// - worklet (the original): a silent JS WorkletSourceNode, i.e. Hermes on the
//   audio thread every render block plus a Synchronizable read.

import type { AudioContext } from 'react-native-audio-api';
import { createSynchronizable, scheduleOnRN } from 'react-native-worklets';
import { isOptimizationEnabled, subscribeOptimizations } from './optimizations';

const TICK_SECONDS = 0.01;
const TICK_MS = 10;

interface TickSource {
  stop: () => void;
}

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

  const startWorkletTicks = (): TickSource => {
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
      stop: () => {
        source.stop();
        source.disconnect();
      },
    };
  };

  const startNativeTicks = (): TickSource => {
    const silence = context.createBuffer(1, Math.round(context.sampleRate), context.sampleRate);
    const source = context.createBufferSource();
    source.buffer = silence;
    source.loop = true;
    source.onPositionChangedInterval = TICK_MS;
    source.onPositionChanged = onTick;
    source.connect(context.destination);
    source.start();
    return {
      stop: () => {
        source.onPositionChanged = null;
        source.stop();
        source.disconnect();
      },
    };
  };

  const start = (native: boolean): TickSource => (native ? startNativeTicks() : startWorkletTicks());
  let ticks = start(isOptimizationEnabled('nativeClock'));
  // Swap live: start the new source before stopping the old one so no tick is missed (a doubled tick is harmless,
  // onTick only fires timers that are due).
  subscribeOptimizations((id, on) => {
    if (id !== 'nativeClock') return;
    const previous = ticks;
    ticks = start(on);
    previous.stop();
  });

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
