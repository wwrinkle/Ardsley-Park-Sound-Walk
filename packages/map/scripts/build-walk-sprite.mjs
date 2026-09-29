#!/usr/bin/env node
// Builds the walk's own sprite sheet (sprites/walk*), for icons Protomaps' light sheet doesn't have. The style loads it
// next to the Protomaps sheet, and its icons are referenced as "walk:<name>" (src/style.ts). Each icon is a badge in
// the same look as Protomaps' POI icons: a rounded square with a pale fill, a coloured border and a glyph.
// Run after changing ICONS: node packages/map/scripts/build-walk-sprite.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Resvg } from '@resvg/resvg-js';

const SPRITES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sprites');

// Colours sampled from Protomaps' civic icons (toilets, library, post office).
const CIVIC = { fill: '#dcebfa', ink: '#8780ab' };

// Glyphs are drawn in a 19 x 19 box, the size of Protomaps' POI icons at 1x.
const ICONS = {
  information: {
    ...CIVIC,
    glyph: (ink) =>
      `<circle cx="9.5" cy="5.6" r="1.5" fill="${ink}"/>` +
      `<rect x="8.4" y="8.2" width="2.2" height="6.6" rx="1.1" fill="${ink}"/>`,
  },
};

const SIZE = 19;

function badge({ fill, ink, glyph }) {
  return `<rect x="0.5" y="0.5" width="18" height="18" rx="4" fill="${fill}" stroke="${ink}" stroke-width="1"/>${glyph(ink)}`;
}

for (const scale of [1, 2]) {
  const names = Object.keys(ICONS);
  const width = names.length * SIZE;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${SIZE}" viewBox="0 0 ${width} ${SIZE}">` +
    names.map((name, i) => `<g transform="translate(${i * SIZE} 0)">${badge(ICONS[name])}</g>`).join('') +
    '</svg>';
  const png = new Resvg(svg, { fitTo: { mode: 'zoom', value: scale } }).render().asPng();
  const index = Object.fromEntries(
    names.map((name, i) => [
      name,
      { x: i * SIZE * scale, y: 0, width: SIZE * scale, height: SIZE * scale, pixelRatio: scale },
    ])
  );
  // Stored names: see sprites/README.md.
  const suffix = scale === 1 ? '' : '-2x';
  fs.writeFileSync(path.join(SPRITES, `walk${suffix}.spritepng`), png);
  fs.writeFileSync(path.join(SPRITES, `walk${suffix}.json`), JSON.stringify(index) + '\n');
}
console.log(`[@sound-walk/map] walk sprite written: ${Object.keys(ICONS).join(', ')}`);
