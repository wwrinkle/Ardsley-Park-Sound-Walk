import { fieldStep } from './field';

test('the level steps through a four-bar sine, 32 steps a bar, from 0.1 to 0.4', () => {
  expect(fieldStep(0).gain).toBeCloseTo(0.25);
  expect(fieldStep(32).gain).toBeCloseTo(0.4);
  expect(fieldStep(64).gain).toBeCloseTo(0.25);
  expect(fieldStep(96).gain).toBeCloseTo(0.1);
  expect(fieldStep(128).gain).toBeCloseTo(fieldStep(0).gain);
  expect(fieldStep(4).gain).not.toBeCloseTo(fieldStep(0).gain);
});

test('the pan steps through the same sine 8 times a bar, from 0.3 to 0.7', () => {
  expect(fieldStep(0).pan).toBeCloseTo(0.5);
  expect(fieldStep(3).pan).toBe(fieldStep(0).pan);
  expect(fieldStep(8).pan).toBeCloseTo(0.7);
  expect(fieldStep(24).pan).toBeCloseTo(0.3);
  expect(fieldStep(36).pan).toBe(fieldStep(4).pan);
});
