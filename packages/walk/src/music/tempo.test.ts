import { barSeconds, TRANSPORT_BPM } from './tempo';

test("a bar is 2 s at the transport's tempo, and shorter as the tempo rises", () => {
  expect(barSeconds(TRANSPORT_BPM)).toBe(2);
  expect(barSeconds(144)).toBeCloseTo(2 / 1.2);
  expect(barSeconds(60)).toBe(4);
});
