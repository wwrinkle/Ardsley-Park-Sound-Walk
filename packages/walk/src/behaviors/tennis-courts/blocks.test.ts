import { overBlocks } from './blocks';

const line = [0, 1, 2].map((time) => ({ time, note: time }));

test('the line plays after each rest and picks up where it stopped', () => {
  const events = overBlocks(line, { lineS: 3, blockS: 3, restS: 1, count: 3 });
  expect(events).toEqual([
    { time: 1, note: 0 },
    { time: 2, note: 1 },
    { time: 4, note: 2 },
    { time: 5, note: 0 },
    { time: 7, note: 1 },
    { time: 8, note: 2 },
  ]);
});

test('a note on the edge of a block goes in the later block', () => {
  const events = overBlocks([{ time: 0.1 + 0.2 }], { lineS: 0.6, blockS: 0.4, restS: 0.1, count: 2 });
  expect(events.map((e) => e.time)).toHaveLength(1);
  expect(events[0].time).toBeCloseTo(0.5);
});
