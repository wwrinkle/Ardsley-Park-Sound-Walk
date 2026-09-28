#!/usr/bin/env node
// maplibre-gl 6 loads its web worker from a file next to its own module (import.meta.url). Metro bundles the module,
// so that file isn't there. Each web app copies the worker (and the shared chunk it imports) into its public/ folder,
// served as WORKER_PATH (src/SoundMap.tsx). Run from the app's postinstall so the copy always matches the installed
// maplibre-gl. Usage: node copy-web-worker.js <app>/public
const fs = require('fs');
const path = require('path');

const publicDir = process.argv[2];
if (!publicDir) {
  console.error('usage: copy-web-worker.js <public dir>');
  process.exit(1);
}
const dist = path.dirname(require.resolve('maplibre-gl/package.json', { paths: [__dirname] })) + '/dist';
const dest = path.resolve(publicDir, 'maplibre');
fs.mkdirSync(dest, { recursive: true });
for (const file of ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']) {
  fs.copyFileSync(path.join(dist, file), path.join(dest, file));
}
console.log(`[@sound-walk/map] maplibre-gl worker copied to ${dest}`);
