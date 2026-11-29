export type Blocks = {
  // How long the line runs before it starts again.
  lineS: number;
  // Each block: a rest, then the line playing for the rest of the block.
  blockS: number;
  restS: number;
  count: number;
};

// One line's notes laid out over `count` blocks: the line runs only while a block plays, and pauses through the rests,
// picking up where it stopped. A note on a block's edge goes in the later block, whatever floating-point error does.
export function overBlocks<T extends { time: number }>(
  line: readonly T[],
  { lineS, blockS, restS, count }: Blocks,
): T[] {
  const playS = blockS - restS;
  const events: T[] = [];
  for (let block = 0; block < count; block++) {
    const fromS = block * playS;
    for (let round = Math.floor(fromS / lineS); round * lineS < fromS + playS; round++) {
      for (const note of line) {
        const atS = round * lineS + note.time - fromS;
        if (atS > -1e-9 && atS < playS - 1e-9) {
          events.push({ ...note, time: block * blockS + restS + atS });
        }
      }
    }
  }
  return events;
}
