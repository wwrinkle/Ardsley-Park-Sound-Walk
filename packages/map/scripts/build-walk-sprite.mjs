#!/usr/bin/env node
// Builds the walk's own sprite sheet (sprites/walk*), for icons Protomaps' light sheet doesn't have. The style loads it
// next to the Protomaps sheet, and its icons are referenced as "walk:<name>" (src/style.ts). Each icon is a badge in
// the same look as Protomaps' POI icons: a rounded square with a pale fill, a colored border and a glyph.
// Run after changing ICONS: node packages/map/scripts/build-walk-sprite.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Resvg } from '@resvg/resvg-js';

const SPRITES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sprites');

// Colors sampled from Protomaps' civic icons (toilets, library, post office).
const CIVIC = { fill: '#dcebfa', ink: '#8780ab' };

// Glyphs are drawn in a 19 x 19 box, the size of Protomaps' POI icons at 1x.
const ICONS = {
  information: {
    ...CIVIC,
    glyph: (ink) =>
      `<circle cx="9.5" cy="5.6" r="1.5" fill="${ink}"/>` +
      `<rect x="8.4" y="8.2" width="2.2" height="6.6" rx="1.1" fill="${ink}"/>`,
  },
  // The standard restroom sign (man | woman), in place of Protomaps' toilet-roll icon.
  toilets: {
    ...CIVIC,
    glyph: (ink) =>
      // man: head, torso, legs
      `<circle cx="5.6" cy="4.6" r="1.4" fill="${ink}"/>` +
      `<rect x="3.9" y="6.6" width="3.4" height="5" rx="0.9" fill="${ink}"/>` +
      `<rect x="4.2" y="10.6" width="1.25" height="4.6" rx="0.6" fill="${ink}"/>` +
      `<rect x="5.75" y="10.6" width="1.25" height="4.6" rx="0.6" fill="${ink}"/>` +
      // divider
      `<rect x="9.1" y="3.2" width="0.8" height="12.6" rx="0.4" fill="${ink}"/>` +
      // woman: head, dress, legs
      `<circle cx="13.4" cy="4.6" r="1.4" fill="${ink}"/>` +
      `<path d="M12.3 6.6 h2.2 q0.5 0 0.65 0.5 l1.45 5.2 h-6.4 l1.45 -5.2 q0.15 -0.5 0.65 -0.5 z" fill="${ink}"/>` +
      `<rect x="12.25" y="11.8" width="1.1" height="3.4" rx="0.55" fill="${ink}"/>` +
      `<rect x="13.45" y="11.8" width="1.1" height="3.4" rx="0.55" fill="${ink}"/>`,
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
    ]),
  );
  // Stored names: see sprites/README.md.
  const suffix = scale === 1 ? '' : '-2x';
  fs.writeFileSync(path.join(SPRITES, `walk${suffix}.spritepng`), png);
  fs.writeFileSync(path.join(SPRITES, `walk${suffix}.json`), JSON.stringify(index) + '\n');
}
console.log(`[@ardsley-park-sound-walk/map] walk sprite written: ${Object.keys(ICONS).join(', ')}`);
