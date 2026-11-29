import { weightedChoice } from './choose';

describe('weightedChoice', () => {
  const items = [
    ['a', 3],
    ['b', 1],
  ] as const;

  it('splits the range by weight', () => {
    expect([0, 0.74, 0.75, 0.99].map((r) => weightedChoice(items, () => r))).toEqual(['a', 'a', 'b', 'b']);
  });

  it('never runs off the end', () => {
    expect(weightedChoice(items, () => 1)).toBe('b');
  });
});
