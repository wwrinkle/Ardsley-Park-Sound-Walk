// Generates the walker's app icons and web favicon from one drawing: a tree that is also a stem-down eighth note
// (canopy = note head, trunk = stem, a root curling right = flag), on cream. Run `npm run icons` after changing it;
// the PNGs it writes to apps/walker/assets/ are committed. apps/walker/app.json points at them, and Android's
// adaptive-icon backgroundColor there should match CREAM. The native projects pick the icons up on the next
// `npx expo prebuild`.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const ASSETS = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'walker', 'assets');

const CREAM = '#f4ecd8';
const GREEN = '#3f7a3a';
const BROWN = '#6b4630';

// The mark on a 100×100 grid, drawn over a background. `rings` colours the canopy's rings (the background colour, or
// black inside the monochrome icon's mask).
const tree = ({ trunk = BROWN, canopy = GREEN, rings = CREAM } = {}) =>
  `<path d="M50 60 V86 C62 86 72 80 74 68" fill="none" stroke="${trunk}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<circle cx="50" cy="38" r="27" fill="${canopy}"/>` +
  `<circle cx="50" cy="38" r="16" fill="none" stroke="${rings}" stroke-width="5"/>` +
  `<circle cx="50" cy="38" r="5" fill="${rings}"/>`;

// Android's adaptive icons crop the foreground to a mask anywhere inside the middle 66 of 108 dp, so the mark is
// shrunk into that circle there. The tree spans y 11–90.5, centred on y 51.
const SAFE = (g) => `<g transform="translate(50 50) scale(0.66) translate(-50 -51)">${g}</g>`;

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`;
const square = `<rect width="100" height="100" fill="${CREAM}"/>`;

const ICONS = {
  // iOS and the default icon: full bleed and opaque (iOS rounds the corners itself).
  'icon.svg': svg(square + tree()),
  'icon.png': [1024, svg(square + tree())],
  // Web: rounded corners, as a browser tab shows the image as it is.
  'favicon.png': [48, svg(`<rect width="100" height="100" rx="22" fill="${CREAM}"/>` + tree())],
  'android-icon-foreground.png': [512, svg(SAFE(tree()))],
  'android-icon-background.png': [512, svg(square)],
  // Themed icons: Android uses only the alpha, so the rings are cut out with a mask.
  'android-icon-monochrome.png': [
    432,
    svg(
      `<mask id="m"><rect width="100" height="100" fill="black"/>${SAFE(tree({ trunk: 'white', canopy: 'white', rings: 'black' }))}</mask>` +
        `<rect width="100" height="100" fill="black" mask="url(#m)"/>`,
    ),
  ],
};

for (const [name, spec] of Object.entries(ICONS)) {
  const out = join(ASSETS, name);
  if (typeof spec === 'string') writeFileSync(out, spec + '\n');
  else {
    const [size, source] = spec;
    writeFileSync(out, new Resvg(source, { fitTo: { mode: 'width', value: size } }).render().asPng());
  }
  console.log(`wrote apps/walker/assets/${name}`);
}
