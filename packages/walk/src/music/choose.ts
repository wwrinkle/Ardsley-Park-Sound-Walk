// One of the items, by weight: [['a', 3], ['b', 1]] gives 'a' three times as often. `random` is for tests.
export function weightedChoice<T>(items: readonly (readonly [T, number])[], random: () => number = Math.random): T {
  const total = items.reduce((sum, [, weight]) => sum + weight, 0);
  let left = random() * total;
  for (const [item, weight] of items) {
    left -= weight;
    if (left < 0) return item;
  }
  return items[items.length - 1][0];
}
