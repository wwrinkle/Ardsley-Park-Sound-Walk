#!/usr/bin/env node
// Copies the samples the walk ships into a web app's public/samples/, where src/samples/sampleFiles.ts points: only the files
// that map lists (the zones' samples, out of the packs in ../samples; src/samples/shipSamples.ts), and the packs' LICENSES.md.
// Native builds bundle them through Metro instead (src/samples/sampleFiles.native.ts). Run from each app's postinstall, by
// `npm run ship-samples` (for the walker), and by the admin's dev server whenever sampleFiles.ts changes (vite.config.ts),
// so the copies match the package. Usage: node copy-web-assets.js <app>/public
const fs = require('fs');
const path = require('path');

const publicDir = process.argv[2];
if (!publicDir) {
  console.error('usage: copy-web-assets.js <public dir>');
  process.exit(1);
}

const packs = path.join(__dirname, '..', 'samples');
const dest = path.resolve(publicDir, 'samples');
const map = fs.readFileSync(path.join(__dirname, '..', 'src', 'samples', 'sampleFiles.ts'), 'utf8');
const files = [...map.matchAll(/'\/samples\/([^']+)'/g)].map((m) => m[1]).concat('LICENSES.md');

fs.rmSync(dest, { recursive: true, force: true });
for (const file of files) {
  fs.mkdirSync(path.dirname(path.join(dest, file)), { recursive: true });
  fs.copyFileSync(path.join(packs, file), path.join(dest, file));
}

console.log(`[@ardsley-park-sound-walk/walk] ${files.length - 1} samples copied to ${dest}`);
