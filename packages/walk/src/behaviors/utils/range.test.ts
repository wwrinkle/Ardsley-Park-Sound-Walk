import { getRangeIndex, getSpeedIndex } from './range';

describe('getRangeIndex', () => {
  it('puts everything below min in slot 0 and from max up in the last', () => {
    expect(getRangeIndex(-Infinity, 6, 0.5, 2.5)).toBe(0);
    expect(getRangeIndex(0.49, 6, 0.5, 2.5)).toBe(0);
    expect(getRangeIndex(2.5, 6, 0.5, 2.5)).toBe(5);
    expect(getRangeIndex(Infinity, 6, 0.5, 2.5)).toBe(5);
  });

  it('splits min..max evenly, each slot including its low edge', () => {
    expect([0.5, 0.99, 1, 1.5, 2, 2.49].map((v) => getRangeIndex(v, 6, 0.5, 2.5))).toEqual([1, 1, 2, 3, 4, 4]);
  });

  it('never gives the open slot for a value just below max', () => {
    expect(getRangeIndex(40 - 1e-12, 14, -20, 40)).toBe(12);
  });

  it('rejects NaN and bad arguments', () => {
    expect(() => getRangeIndex(NaN, 6, 0, 1)).toThrow();
    expect(() => getRangeIndex(0, 2, 0, 1)).toThrow();
    expect(() => getRangeIndex(0, 4.5, 0, 1)).toThrow();
    expect(() => getRangeIndex(0, 6, 1, 1)).toThrow();
  });
});

describe('getSpeedIndex', () => {
  it('gives half-meter-per-second slots from 0.5 to 2.5 by default', () => {
    expect([0, 0.49, 0.5, 1.4, 1.5, 2.49, 2.5, 6].map((v) => getSpeedIndex(v))).toEqual([0, 0, 1, 2, 3, 4, 5, 5]);
  });

  it('takes an array length as segments', () => {
    const paces = ['still', 'walk', 'fast'];
    expect(paces[getSpeedIndex(0.2, paces.length)]).toBe('still');
    expect(paces[getSpeedIndex(1.4, paces.length)]).toBe('walk');
    expect(paces[getSpeedIndex(2.6, paces.length)]).toBe('fast');
  });

  it('takes its own range', () => {
    expect(getSpeedIndex(1.4, 4, 1, 3)).toBe(1);
    expect(getSpeedIndex(2.2, 4, 1, 3)).toBe(2);
  });
});
