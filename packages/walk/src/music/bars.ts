// The bar numbers from `from` up to, not including, `to`: barNumbers(4, 8) is [4, 5, 6, 7]. For laying a part's
// Tone.Part events over the bars of an arrangement it plays in.
export const barNumbers = (from: number, to: number): number[] =>
  Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
