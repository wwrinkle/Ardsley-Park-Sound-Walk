import { getTempIndex } from './weather';

describe('getTempIndex', () => {
  it('gives 5-degree slots from -20 to 40 by default', () => {
    expect([-40, -20.1, -20, -15, 0, 11.1, 39.9, 40, 55].map((t) => getTempIndex(t))).toEqual([
      0, 0, 1, 2, 5, 7, 12, 13, 13,
    ]);
  });

  it('takes an array length as segments', () => {
    const scales = ['cold', 'mild', 'warm', 'hot'];
    // 4 segments: below -20, [-20, 10), [10, 40), and 40 up.
    expect(scales[getTempIndex(-25, scales.length)]).toBe('cold');
    expect(scales[getTempIndex(9.9, scales.length)]).toBe('mild');
    expect(scales[getTempIndex(10, scales.length)]).toBe('warm');
    expect(scales[getTempIndex(41, scales.length)]).toBe('hot');
  });

  it('takes its own range', () => {
    expect(getTempIndex(12, 8, 0, 30)).toBe(3);
    expect(getTempIndex(-1, 8, 0, 30)).toBe(0);
    expect(getTempIndex(30, 8, 0, 30)).toBe(7);
  });

  it('rejects NaN', () => {
    expect(() => getTempIndex(NaN)).toThrow();
  });
});
