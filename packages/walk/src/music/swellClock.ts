// A line whose tempo swells: faster, then slower, round and round, while the transport keeps its own steady time. The
// tempo is the transport's times `swellRate`, a slow sine (1 ± depth over `periodBars`), and the line runs on a Tone.Clock
// of its own, whose frequency (steps per second) follows that curve. Tone works out where the clock's steps fall from
// its frequency's automation, so only the curve needs scheduling: in straight segments, a couple of bars ahead.
//
// Every entry lines the clock up with the transport: the line is where it would be had it been swelling since the
// transport's bar 0 (`swellPosition`), so lines with the same swell stay together and the phase holds across entries.
import * as Tone from 'tone';
import { barSeconds, TRANSPORT_BPM } from './tempo';

const BAR_S = barSeconds(TRANSPORT_BPM);

export type Swell = {
  // How far the tempo swings either way, as a fraction of the transport's: below 1, or the line would stop.
  depth: number;
  // How many of the transport's bars one swell takes.
  periodBars: number;
  // Where in its swell the line starts at bar 0, 0 to 1.
  phase?: number;
};

const angle = (bars: number, s: Swell) => 2 * Math.PI * (bars / s.periodBars + (s.phase ?? 0));

// The line's tempo, as a multiple of the transport's, `bars` into the transport.
export const swellRate = (bars: number, s: Swell): number => 1 + s.depth * Math.sin(angle(bars, s));

// How many of its own bars the line has played `bars` into the transport: the rate, summed up from bar 0.
export const swellPosition = (bars: number, s: Swell): number =>
  bars + ((s.depth * s.periodBars) / (2 * Math.PI)) * (Math.cos(angle(0, s)) - Math.cos(angle(bars, s)));

// The transport bar at which the line reaches `position` of its own bars (the other way round from swellPosition).
export function swellBarsAt(position: number, s: Swell): number {
  let bars = position;
  for (let i = 0; i < 20; i++) bars -= (swellPosition(bars, s) - position) / swellRate(bars, s);
  return bars;
}

// The curve's straight segments per transport bar: close enough that the steps land within a fraction of a
// millisecond of the true curve.
const SEGMENTS_PER_BAR = 16;
// How far ahead of the audio the curve is scheduled.
const AHEAD_BARS = 2;
// How long after it is made the clock starts, in seconds: just past now, so nothing is scheduled in the past.
const START_AFTER_S = 0.05;

export type SwellClockOptions = {
  swell: Swell;
  // The line's steps per bar of its own: 24 fits quarters, eighths and sixths.
  stepsPerBar: number;
  // Called for every step, ahead of time: `step` counts from the line's bar 0, and `stepS` is how long a step lasts now.
  onStep: (time: number, step: number, stepS: number) => void;
};

export function createSwellClock({ swell, stepsPerBar, onStep }: SwellClockOptions): { dispose: () => void } {
  if (!(swell.depth >= 0 && swell.depth < 1))
    throw new Error(`A swell's depth must be from 0 to below 1: ${swell.depth}`);
  const transport = Tone.getTransport();
  const baseHz = stepsPerBar / BAR_S;
  const clock = new Tone.Clock(
    (time, ticks) => onStep(time, ticks ?? 0, 1 / clock.frequency.getValueAtTime(time)),
    baseHz,
  );

  // The curve: from `time` (`bars` into the transport) on, scheduled up to AHEAD_BARS past it.
  let until: number | null = null;
  const schedule = (time: number, bars: number) => {
    const timeOf = (b: number) => time + (b - bars) * BAR_S;
    if (until === null) {
      clock.frequency.setValueAtTime(baseHz * swellRate(bars, swell), time);
      until = bars;
    }
    for (let k = Math.floor(until * SEGMENTS_PER_BAR) + 1; k <= (bars + AHEAD_BARS) * SEGMENTS_PER_BAR; k++) {
      const b = k / SEGMENTS_PER_BAR;
      clock.frequency.linearRampToValueAtTime(baseHz * swellRate(b, swell), timeOf(b));
      until = b;
    }
  };

  const now = Tone.now() + START_AFTER_S;
  const nowBars = transport.getSecondsAtTime(now) / BAR_S;
  schedule(now, nowBars);
  // Start on the line's next step, counting from its bar 0.
  const first = Math.ceil(stepsPerBar * swellPosition(nowBars, swell) - 1e-9);
  const firstBars = swellBarsAt(first / stepsPerBar, swell);
  clock.start(now + (firstBars - nowBars) * BAR_S, first);

  const loop = new Tone.Loop((time) => schedule(time, transport.getSecondsAtTime(time) / BAR_S), BAR_S).start(0);

  return {
    dispose: () => {
      loop.dispose();
      clock.dispose();
    },
  };
}
