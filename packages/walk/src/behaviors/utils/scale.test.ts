import { midiToHz, scaleMidi } from './scale';

describe('scaleMidi', () => {
  it('walks up a scale from its tonic', () => {
    expect([0, 1, 2, 3].map((n) => scaleMidi('e1:major:pentatonic', n))).toEqual([28, 30, 32, 35]);
    expect([0, 1, 2, 3].map((n) => scaleMidi('a2:minor:pentatonic', n))).toEqual([45, 48, 50, 52]);
  });

  it('spells flats and the chromatic scale by pitch', () => {
    expect([0, 1, 2, 3].map((n) => scaleMidi('eb1:chromatic', n))).toEqual([27, 28, 29, 30]);
    expect(scaleMidi('db1:major:pentatonic', 0)).toBe(25);
  });

  it('carries on in the next octave, both ways', () => {
    expect(scaleMidi('g2:major', 7)).toBe(55);
    expect(scaleMidi('g2:major', 8)).toBe(57);
    expect(scaleMidi('g2:major', -1)).toBe(42);
  });

  it('rejects an unknown scale', () => {
    expect(() => scaleMidi('e1:nonsense', 0)).toThrow();
  });
});

test('midiToHz', () => {
  expect(midiToHz(69)).toBe(440);
  expect(midiToHz(57)).toBeCloseTo(220);
});
