import * as Tone from 'tone';

// A loop of events at exact times in seconds. Tone.Part would round them to the transport's ticks, and lines slowed by
// factors like 1.65 don't land on ticks.
export type TimelineEvent<T> = { atS: number; value: T };
export type DueEvent<T> = { value: T; offsetS: number; loop: number };

const WINDOW_S = 0.25;

// The events from `fromS` (transport seconds) for `lengthS`, however many times round. `events` is sorted by time.
export function eventsInWindow<T>(
  events: readonly TimelineEvent<T>[],
  periodS: number,
  fromS: number,
  lengthS: number,
): DueEvent<T>[] {
  const due: DueEvent<T>[] = [];
  const toS = fromS + lengthS;
  for (let loop = Math.floor(fromS / periodS); loop * periodS < toS; loop++) {
    const start = loop * periodS;
    for (const event of events) {
      const at = start + event.atS;
      if (at >= toS) break;
      if (at >= fromS) due.push({ value: event.value, offsetS: at - fromS, loop });
    }
  }
  return due;
}

// Plays `events` round and round in time with the transport, picking up wherever it is. `play` gets the event, its
// audio-context time, and how many times round this is.
export function createTimeline<T>(
  events: readonly TimelineEvent<T>[],
  periodS: number,
  play: (value: T, time: number, loop: number) => void,
) {
  const transport = Tone.getTransport();
  return new Tone.Loop((time) => {
    // A whole number of windows, so floating-point error can't drop or repeat an event at a window's edge.
    const fromS = Math.round(transport.getSecondsAtTime(time) / WINDOW_S) * WINDOW_S;
    for (const { value, offsetS, loop } of eventsInWindow(events, periodS, fromS, WINDOW_S)) {
      play(value, time + offsetS, loop);
    }
  }, WINDOW_S).start(0);
}
