#!/usr/bin/env node
// Writes the licenses each app ships with (apps/<app>/src/licenses.json), which its Licenses screen shows: the notices
// of the assets it bundles (samples, voice clips, map data, fonts, icons, native SDKs; ASSETS below) and of every npm
// package it depends on at run time. Runs from each app's postinstall, so the file follows package-lock.json;
// `--check` (in `npm test` at the root) fails while a file is out of date. docs/SAMPLES.md says how a new asset's
// license gets here.
//
// Usage: node scripts/licenses.mjs [walker|admin ...] [--check]
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// The license files of what an app bundles besides npm packages. Every asset folder that ships needs one here.
const SAMPLES = { title: 'Instrument samples', file: 'packages/walk/samples/LICENSES.md' };
const MAP_DATA = { title: 'Map data', file: 'walk-data/LICENSE.md' };
const GLYPHS = { title: 'Map label font (Noto Sans)', file: 'packages/map/glyphs/OFL.txt' };
const SPRITES = { title: 'Map icons (Protomaps, from Mapzen tangrams/icons)', file: 'packages/map/sprites/LICENSE.md' };
const ASSETS = {
  walker: [
    SAMPLES,
    { title: 'Zone-debug voice clips', file: 'apps/walker/assets/zone-debug/LICENSE.md' },
    MAP_DATA,
    GLYPHS,
    SPRITES,
    // Linked by @maplibre/maplibre-react-native through Gradle and CocoaPods, so not in node_modules.
    { title: 'MapLibre Native (iOS and Android map renderer)', file: 'licenses/maplibre-native.md' },
  ],
  admin: [SAMPLES, MAP_DATA, GLYPHS, SPRITES],
};

// Packages that run while building or developing, not in the app (bundler, compilers, code generators, dev tools).
// They aren't listed, and neither is what only they depend on. metro-runtime and @babel/runtime ship, so they stay.
const BUILD_ONLY = new RegExp(
  '^(' +
    [
      'metro(-(?!runtime$)[\\w-]+)?',
      '@babel/(?!runtime$)[\\w-]+',
      'babel-(preset|plugin)-[\\w-]+',
      '@expo/(cli|config|config-plugins|devtools|fingerprint|local-build-cache-provider|metro|metro-config)',
      'expo-modules-autolinking',
      '@react-native/(babel-[\\w-]+|codegen|community-cli-plugin|debugger-[\\w-]+|dev-middleware|gradle-plugin|jest-preset|metro-[\\w-]+)',
      'hermes-compiler',
      'react-devtools-core',
    ].join('|') +
    ')$',
);

const LICENSE_FILE = /^(licen[cs]e|copying|notice)(\.|-|$)/i;

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// The directory of `name` as Node resolves it from `fromDir`, or null if it isn't installed.
function resolvePackage(name, fromDir) {
  for (let dir = fromDir; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'node_modules', name);
    if (fs.existsSync(path.join(candidate, 'package.json'))) return fs.realpathSync(candidate);
    if (dir === path.dirname(dir)) return null;
  }
}

function licenseText(dir) {
  const files = fs
    .readdirSync(dir)
    .filter((f) => LICENSE_FILE.test(f) && fs.statSync(path.join(dir, f)).isFile())
    .sort();
  return files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n').trim()).join('\n\n');
}

// For a package that ships no license file: the standard text of the license its package.json names, with its author
// as the copyright holder. clipper-lib calls the Boost license "BSL".
const TEMPLATE_ALIASES = { BSL: 'BSL-1.0' };
const HOLDERS = [
  // Published from Meta's react-native and metro repositories, whose license files they leave out.
  [/^(@react-native\/|metro-runtime$)/, 'Meta Platforms, Inc. and affiliates.'],
];

function holder(pkg) {
  const fixed = HOLDERS.find(([pattern]) => pattern.test(pkg.name));
  if (fixed) return fixed[1];
  const authors = [pkg.author].flat().map((a) => (typeof a === 'string' ? a : (a?.name ?? '')));
  // Names only: an author given as just an email address counts as none.
  const names = authors.map((a) => a.replace(/<[^>]*>|\([^)]*\)|\S+@\S+/g, '').trim()).filter(Boolean);
  return names.length ? names.join(', ') : `the ${pkg.name} authors`;
}

function templateText(pkg, license) {
  const file = path.join(ROOT, 'licenses', 'templates', `${TEMPLATE_ALIASES[license] ?? license}.txt`);
  if (!fs.existsSync(file)) return '';
  return fs.readFileSync(file, 'utf8').replace('{holder}', holder(pkg)).trim();
}

function licenseName(pkg) {
  const license = pkg.license ?? pkg.licenses;
  if (typeof license === 'string') return license;
  if (Array.isArray(license)) return license.map((l) => l.type ?? l).join(' OR ');
  return license?.type ?? 'UNKNOWN';
}

// Every package the app needs at run time: its dependencies, theirs, and the peers they require, not devDependencies,
// optional peers (an app that wants one depends on it itself) or BUILD_ONLY packages. The workspace's own packages
// are followed but not listed.
function runtimePackages(appDir) {
  const found = new Map();
  const seen = new Set();
  const visit = (dir) => {
    if (seen.has(dir)) return;
    seen.add(dir);
    const pkg = readJson(path.join(dir, 'package.json'));
    const ours = dir.startsWith(ROOT) && !dir.includes(`${path.sep}node_modules${path.sep}`);
    if (!ours) found.set(`${pkg.name}@${pkg.version}`, { pkg, dir });
    const optionalPeers = pkg.peerDependenciesMeta ?? {};
    const wanted = [
      ...Object.keys(pkg.dependencies ?? {}).map((name) => [name, true]),
      ...Object.keys(pkg.optionalDependencies ?? {}).map((name) => [name, false]),
      ...Object.keys(pkg.peerDependencies ?? {})
        .filter((name) => !optionalPeers[name]?.optional)
        .map((name) => [name, true]),
    ];
    for (const [name, required] of wanted) {
      if (BUILD_ONLY.test(name)) continue;
      const child = resolvePackage(name, dir);
      if (child) visit(child);
      else if (required && !ours) console.warn(`[licenses] ${pkg.name} needs ${name}, which isn't installed`);
    }
  };
  visit(appDir);
  return [...found.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function build(app) {
  const appDir = path.join(ROOT, 'apps', app);
  const assets = ASSETS[app].map(({ title, file }) => ({
    title,
    text: fs.readFileSync(path.join(ROOT, file), 'utf8').trim(),
  }));
  // Packages with the same license text share one entry.
  const groups = new Map();
  const missing = [];
  for (const [id, { pkg, dir }] of runtimePackages(appDir)) {
    const license = licenseName(pkg);
    const text = licenseText(dir) || templateText(pkg, license);
    if (!text) missing.push(`${id} (${license})`);
    const key = `${license}\n${text}`;
    if (!groups.has(key)) groups.set(key, { license, packages: [], text });
    groups.get(key).packages.push(id);
  }
  const packages = [...groups.values()].sort(
    (a, b) => a.license.localeCompare(b.license) || a.packages[0].localeCompare(b.packages[0]),
  );
  return { json: JSON.stringify({ assets, packages }, null, 1) + '\n', missing };
}

const args = process.argv.slice(2);
const check = args.includes('--check');
const apps = args.filter((a) => !a.startsWith('--'));
let stale = false;
for (const app of apps.length ? apps : Object.keys(ASSETS)) {
  if (!ASSETS[app]) throw new Error(`Unknown app "${app}"`);
  const { json, missing } = build(app);
  const target = path.join(ROOT, 'apps', app, 'src', 'licenses.json');
  if (check) {
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== json) {
      console.error(`[licenses] ${path.relative(ROOT, target)} is out of date: run node scripts/licenses.mjs ${app}`);
      stale = true;
    }
  } else {
    fs.writeFileSync(target, json);
    const count = JSON.parse(json).packages.reduce((n, g) => n + g.packages.length, 0);
    console.log(`[licenses] ${path.relative(ROOT, target)}: ${count} packages, ${ASSETS[app].length} asset notices`);
  }
  if (missing.length) {
    console.error(
      `[licenses] ${app}: no license text for ${missing.join(', ')}: add a template to licenses/templates/`,
    );
    stale = true;
  }
}
if (stale) process.exit(1);
