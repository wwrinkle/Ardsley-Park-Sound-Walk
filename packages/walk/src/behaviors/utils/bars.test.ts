import { barNumbers } from './bars';

describe('barNumbers', () => {
  it('counts from `from` up to, not including, `to`', () => {
    expect(barNumbers(4, 8)).toEqual([4, 5, 6, 7]);
    expect(barNumbers(0, 1)).toEqual([0]);
  });

  it('is empty when `to` is not above `from`', () => {
    expect(barNumbers(3, 3)).toEqual([]);
    expect(barNumbers(5, 2)).toEqual([]);
  });
});
