#!/usr/bin/env node
// Copies what the web SoundMap loads at runtime into a web app's public/ folder. Run from the app's postinstall so the
// copies always match the installed packages. Usage: node copy-web-assets.js <app>/public
//   maplibre/  maplibre-gl 6 loads its web worker from a file next to its own module (import.meta.url). Metro bundles
//              the module, so that file isn't there; src/SoundMap.tsx points setWorkerUrl here instead.
//   glyphs/    the bundled label fonts (../glyphs) and icon sprites (../sprites), read through the style's glyphs
//   sprites/   and sprite URLs (src/webAssets.ts).
const fs = require('fs');
const path = require('path');

const publicDir = process.argv[2];
if (!publicDir) {
  console.error('usage: copy-web-assets.js <public dir>');
  process.exit(1);
}

const dist = path.join(path.dirname(require.resolve('maplibre-gl/package.json', { paths: [__dirname] })), 'dist');
const workerDest = path.resolve(publicDir, 'maplibre');
fs.mkdirSync(workerDest, { recursive: true });
for (const file of ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']) {
  fs.copyFileSync(path.join(dist, file), path.join(workerDest, file));
}

for (const dir of ['glyphs', 'sprites']) {
  const dest = path.resolve(publicDir, dir);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(path.join(__dirname, '..', dir), dest, { recursive: true });
}
// Back to the names MapLibre asks for (sprites/README.md explains the stored names).
const SPRITE_NAMES = {
  'light.spritepng': 'light.png',
  'light-2x.spritepng': 'light@2x.png',
  'light-2x.json': 'light@2x.json',
  'walk.spritepng': 'walk.png',
  'walk-2x.spritepng': 'walk@2x.png',
  'walk-2x.json': 'walk@2x.json',
};
for (const [stored, served] of Object.entries(SPRITE_NAMES)) {
  fs.renameSync(path.resolve(publicDir, 'sprites', stored), path.resolve(publicDir, 'sprites', served));
}

console.log(
  `[@ardsley-park-sound-walk/map] maplibre-gl worker, glyphs and sprites copied to ${path.resolve(publicDir)}`,
);
