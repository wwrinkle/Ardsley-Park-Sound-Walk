// Smooth random, like Strudel's perlin: a random value from 0 to 1 at every whole number, eased from one to the next.
// The same every time (each whole number's value is a hash of it), so a line built on it repeats from walk to walk.

// The value at a whole number.
export function wholeRandom(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// The value at `t`, which may be fractional.
export function smoothRandom(t: number): number {
  const whole = Math.floor(t);
  const f = t - whole;
  const eased = f * f * (3 - 2 * f);
  return wholeRandom(whole) + (wholeRandom(whole + 1) - wholeRandom(whole)) * eased;
}
