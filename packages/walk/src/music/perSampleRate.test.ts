import { perSampleRate } from './perSampleRate';

test('makes each rate once', () => {
  const make = jest.fn((rate: number) => new Float32Array(rate / 1000));
  const get = perSampleRate(make);
  expect(get(44100)).toBe(get(44100));
  expect(get(48000)).toHaveLength(48);
  expect(make).toHaveBeenCalledTimes(2);
});
