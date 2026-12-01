import { barSeconds, tempo, TRANSPORT_BPM } from './tempo';

test("a bar is 2 s at the transport's tempo, and shorter as the tempo rises", () => {
  expect(barSeconds(TRANSPORT_BPM)).toBe(2);
  expect(barSeconds(144)).toBeCloseTo(2 / 1.2);
  expect(barSeconds(60)).toBe(4);
});

test("a zone's tempo, against the transport's", () => {
  const t = tempo(72);
  expect(t.ratio).toBeCloseTo(120 / 72);
  expect(t.barS).toBeCloseTo(2 * t.ratio);
  expect(t.beatS).toBeCloseTo(t.barS / 4);
  expect(t.sixteenthS).toBeCloseTo(t.barS / 16);
  expect(t.bars(10)).toBeCloseTo(10 * t.barS);
  expect(t.barsAt(t.bars(3.5))).toBeCloseTo(3.5);
  expect(tempo(TRANSPORT_BPM).ratio).toBe(1);
});
