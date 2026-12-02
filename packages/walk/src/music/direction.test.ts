import { behindCutoffHz, NEAR_M, pointDirection } from './direction';

test('a point ahead is in the middle, to the right is right, behind is muffled', () => {
  const at = (bearing: number) => pointDirection(bearing, 20, 90);
  expect(at(90).pan).toBeCloseTo(0);
  expect(at(90).behind).toBeCloseTo(0);
  expect(at(180).pan).toBeCloseTo(1);
  expect(at(0).pan).toBeCloseTo(-1);
  expect(at(270).pan).toBeCloseTo(0);
  expect(at(270).behind).toBeCloseTo(1);
  // Bearings wrap round north.
  expect(pointDirection(10, 20, 350).pan).toBeCloseTo(Math.sin(Math.PI / 9));
});

test('close to the point, and with no heading or position, it is in the middle', () => {
  expect(pointDirection(180, NEAR_M / 2, 90).pan).toBeCloseTo(0.5);
  expect(pointDirection(180, 0, 90)).toEqual({ pan: 0, behind: 0 });
  expect(pointDirection(180, 20, null)).toEqual({ pan: 0, behind: 0 });
  expect(pointDirection(null, null, 90)).toEqual({ pan: 0, behind: 0 });
});

test('the cutoff closes from open ahead to 2.5 kHz behind', () => {
  expect(behindCutoffHz(0)).toBeCloseTo(18000);
  expect(behindCutoffHz(1)).toBeCloseTo(2500);
});
