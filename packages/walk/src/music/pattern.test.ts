import { barNumbers } from './bars';
import { patternEvents } from './pattern';
import { scaleMidi } from './scale';

describe('patternEvents', () => {
  const pattern = [[[0, 0, 0.5] as const, [2, 0.5, 0.5] as const], [[4, 0, 1] as const]];

  it('repeats the pattern over the bars, in seconds', () => {
    const events = patternEvents({ pattern, bars: barNumbers(1, 4), barS: 2, scale: 'c4:major' });
    expect(events).toEqual([
      { time: 2, midi: scaleMidi('c4:major', 4), holdS: 2 },
      { time: 4, midi: scaleMidi('c4:major', 0), holdS: 1 },
      { time: 5, midi: scaleMidi('c4:major', 2), holdS: 1 },
      { time: 6, midi: scaleMidi('c4:major', 4), holdS: 2 },
    ]);
  });

  it('holds each note for `clip` of its length', () => {
    const events = patternEvents({ pattern, bars: [0], barS: 2, scale: 'c4:major', clip: 0.9 });
    expect(events.map((e) => e.holdS)).toEqual([0.9, 0.9]);
  });

  it('takes note names, with no scale', () => {
    const events = patternEvents({ pattern: [[['Bb4', 0, 1] as const]], bars: [0], barS: 2 });
    expect(events).toEqual([{ time: 0, midi: 70, holdS: 2 }]);
  });

  it('needs a scale for degrees', () => {
    expect(() => patternEvents({ pattern, bars: [0], barS: 2 })).toThrow();
  });
});
