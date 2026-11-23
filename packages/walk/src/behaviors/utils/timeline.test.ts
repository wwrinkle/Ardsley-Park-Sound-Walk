import { eventsInWindow, type TimelineEvent } from './timeline';

const events: TimelineEvent<string>[] = [
  { atS: 0, value: 'a' },
  { atS: 1, value: 'b' },
  { atS: 2.9, value: 'c' },
];

describe('eventsInWindow', () => {
  it('finds the events in the window, with their offsets', () => {
    expect(eventsInWindow(events, 3, 0.75, 0.5)).toEqual([{ value: 'b', offsetS: 0.25, loop: 0 }]);
  });

  it('includes the start of the window and not its end', () => {
    expect(eventsInWindow(events, 3, 1, 0.25).map((e) => e.value)).toEqual(['b']);
    expect(eventsInWindow(events, 3, 0.75, 0.25)).toEqual([]);
  });

  it('crosses the loop point', () => {
    const due = eventsInWindow(events, 3, 2.75, 0.5);
    expect(due.map((e) => [e.value, e.loop])).toEqual([
      ['c', 0],
      ['a', 1],
    ]);
    expect(due[1].offsetS).toBeCloseTo(0.25);
  });

  it('plays every event once across consecutive windows', () => {
    const seen: string[] = [];
    for (let w = 0; w < 48; w++) seen.push(...eventsInWindow(events, 3, w * 0.25, 0.25).map((e) => e.value));
    expect(seen.join('')).toBe('abc'.repeat(4));
  });
});
