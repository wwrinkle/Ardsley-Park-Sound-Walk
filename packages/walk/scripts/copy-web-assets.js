#!/usr/bin/env node
// Copies the walk's bundled samples (../samples, from scripts/soundfont-samples.py) into a web app's public/samples/,
// where src/sampleFiles.ts points. Native builds bundle them through Metro instead (src/sampleFiles.native.ts). Run
// from the app's postinstall so the copies always match the package. Usage: node copy-web-assets.js <app>/public
const fs = require('fs');
const path = require('path');

const publicDir = process.argv[2];
if (!publicDir) {
  console.error('usage: copy-web-assets.js <public dir>');
  process.exit(1);
}

const dest = path.resolve(publicDir, 'samples');
fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(path.join(__dirname, '..', 'samples'), dest, { recursive: true });

console.log(`[@sound-walk/walk] samples copied to ${dest}`);
