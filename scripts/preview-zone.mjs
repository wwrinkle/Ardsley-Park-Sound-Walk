#!/usr/bin/env node
// Plays a zone in the zone preview (apps/admin/preview.html). VS Code runs it on Ctrl+Shift+B (.vscode/tasks.json) with
// the open file; `npm run zone -- benches` does the same from a terminal.
//
//   node scripts/preview-zone.mjs <zone file or zone id>   start the server if needed, and play that zone
//   node scripts/preview-zone.mjs --stop                   stop the server, if this script started it
//
// With a preview page open, it switches that page to the zone. Otherwise it opens one in the default browser.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ADMIN = path.join(ROOT, 'apps/admin');
const CACHE = path.join(ROOT, 'node_modules/.cache/zone-preview');
const PID_FILE = path.join(CACHE, 'server.pid');
const LOG_FILE = path.join(CACHE, 'server.log');
const PORT = 5173;
const BASE = `http://localhost:${PORT}`;
const BEHAVIORS = path.join(ROOT, 'packages/walk/src/behaviors');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fail(text) {
  console.error(text);
  process.exit(1);
}

// The zone a file or id means: any file in a zone's folder means that zone. Null for the registry or types (plays
// whatever the page has).
function zoneFrom(arg) {
  if (/^[a-z0-9-]+$/.test(arg)) return arg;
  const relative = path.relative(BEHAVIORS, path.resolve(arg));
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    fail('Open a file in a zone folder (packages/walk/src/behaviors/<zone>/) first.');
  }
  const [folder, ...rest] = relative.split(path.sep);
  if (rest.length === 0) return null;
  return fs.existsSync(path.join(BEHAVIORS, folder, 'index.ts')) ? folder : null;
}

// 'ours', 'other' (something else has the port) or 'none'.
async function serverState() {
  try {
    const response = await fetch(`${BASE}/api/preview-zone`);
    const body = await response.json().catch(() => null);
    return body?.ardsleyParkSoundWalk ? 'ours' : 'other';
  } catch {
    return 'none';
  }
}

async function ensureServer() {
  const state = await serverState();
  if (state === 'ours') return;
  if (state === 'other') fail(`Something else is using port ${PORT}.`);
  fs.mkdirSync(CACHE, { recursive: true });
  const log = fs.openSync(LOG_FILE, 'w');
  const vite = path.join(ROOT, 'node_modules/.bin/vite');
  const child = spawn(vite, ['--port', String(PORT), '--strictPort'], {
    cwd: ADMIN,
    detached: true,
    stdio: ['ignore', log, log],
  });
  child.unref();
  fs.writeFileSync(PID_FILE, String(child.pid));
  for (let i = 0; i < 100; i++) {
    await sleep(200);
    if ((await serverState()) === 'ours') {
      console.log('Started the preview server. Stop it with the "Stop zone preview server" task.');
      return;
    }
  }
  fail(`The preview server didn't start. Its log: ${LOG_FILE}`);
}

function stopServer() {
  let pid;
  try {
    pid = Number(fs.readFileSync(PID_FILE, 'utf8'));
  } catch {
    console.log('No preview server was started by this script.');
    return;
  }
  fs.rmSync(PID_FILE);
  try {
    // Its own process group (detached above).
    process.kill(-pid);
    console.log('Stopped the preview server.');
  } catch {
    console.log('The preview server had already stopped.');
  }
}

function openBrowser(url) {
  const command = process.platform === 'darwin' ? 'open' : 'xdg-open';
  spawn(command, [url], { detached: true, stdio: 'ignore' }).unref();
}

const arg = process.argv[2];
if (arg === '--stop') {
  stopServer();
} else {
  if (!arg) fail('Usage: preview-zone.mjs <zone file or zone id> | --stop');
  const zone = zoneFrom(arg);
  await ensureServer();
  const response = await fetch(`${BASE}/api/preview-zone`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ zone }),
  });
  if (!response.ok) fail(`The preview server refused it: ${await response.text()}`);
  const { open } = await response.json();
  if (open) {
    console.log(zone ? `Preview switched to ${zone}.` : 'Preview is open.');
  } else {
    const url = `${BASE}/preview.html${zone ? `?zone=${zone}` : ''}`;
    openBrowser(url);
    console.log(`Opened ${url}. Press Play there.`);
  }
}
